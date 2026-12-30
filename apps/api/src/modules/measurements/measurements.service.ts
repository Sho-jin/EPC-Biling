import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { CalculationsService } from '../calculations/calculations.service';
import { MeasurementSign } from '@epc-billflow/shared';
import Decimal from 'decimal.js';

export interface CreateMeasurementDto {
  sign: MeasurementSign | number;
  description?: string;
  chainageOrLocation?: string;
  numberUnits?: number;
  length?: number;
  width?: number;
  heightOrDepth?: number;
  formulaTemplate?: string;
}

export interface UpdateMeasurementDto extends Partial<CreateMeasurementDto> {
  rowVersion: number;
}

interface MeasurementUser {
  userId: string;
  companyId: string;
}

@Injectable()
export class MeasurementsService {
  private readonly logger = new Logger(MeasurementsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly calculationsService: CalculationsService
  ) {}

  /** Creates a measurement only on the user's assigned project's current editable revision. */
  async createMeasurement(billItemId: string, dto: CreateMeasurementDto, user: MeasurementUser) {
    return this.databaseService.withTransaction(async (client) => {
      const item = await this.lockAndAuthorizeBillItem(client, billItemId, user);
      const calcQty = this.calculationsService.calculateMeasurementQuantity({
        sign: dto.sign ?? 1,
        numberUnits: dto.numberUnits ?? 1,
        length: dto.length,
        width: dto.width,
        heightOrDepth: dto.heightOrDepth,
      });

      const measRes = await client.query(
        `INSERT INTO measurements (
          bill_item_id, sign, description, chainage_or_location,
          number_units, length, width, height_or_depth, calculated_qty,
          formula_template, row_version, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11)
        RETURNING *`,
        [
          billItemId,
          dto.sign ?? 1,
          dto.description || null,
          dto.chainageOrLocation || null,
          dto.numberUnits ?? 1,
          dto.length ?? null,
          dto.width ?? null,
          dto.heightOrDepth ?? null,
          calcQty.toFixed(4),
          dto.formulaTemplate || null,
          user.userId,
        ]
      );

      await this.recalculateBillItemTotals(client, billItemId, item.certified_rate, item.previous_qty);
      return measRes.rows[0];
    });
  }

  /** Updates a measurement with parent-first locking and optimistic concurrency. */
  async updateMeasurement(measId: string, dto: UpdateMeasurementDto, user: MeasurementUser) {
    this.assertValidRowVersion(dto.rowVersion);

    return this.databaseService.withTransaction(async (client) => {
      const locator = await client.query(
        `SELECT bill_item_id FROM measurements WHERE id = $1`,
        [measId]
      );
      if (locator.rows.length === 0) {
        throw new NotFoundException(`Measurement with ID ${measId} not found`);
      }

      // Always acquire locks in the same order: bill -> revision -> bill item -> measurement.
      const item = await this.lockAndAuthorizeBillItem(client, locator.rows[0].bill_item_id, user);
      const existingRes = await client.query(
        `SELECT * FROM measurements WHERE id = $1 AND bill_item_id = $2 FOR UPDATE`,
        [measId, item.id]
      );
      if (existingRes.rows.length === 0) {
        throw new NotFoundException(`Measurement with ID ${measId} not found`);
      }
      const existing = existingRes.rows[0];

      if (Number(existing.row_version) !== dto.rowVersion) {
        throw new ConflictException(
          `Concurrent update conflict on measurement ${measId}: Database version is ${existing.row_version}, your version is ${dto.rowVersion}. Please refresh.`
        );
      }

      const sign = dto.sign !== undefined ? dto.sign : existing.sign;
      const numUnits = dto.numberUnits !== undefined ? dto.numberUnits : existing.number_units;
      const length = dto.length !== undefined ? dto.length : existing.length;
      const width = dto.width !== undefined ? dto.width : existing.width;
      const height = dto.heightOrDepth !== undefined ? dto.heightOrDepth : existing.height_or_depth;
      const calcQty = this.calculationsService.calculateMeasurementQuantity({
        sign,
        numberUnits: numUnits,
        length,
        width,
        heightOrDepth: height,
      });

      const updateRes = await client.query(
        `UPDATE measurements
         SET sign = $1, description = $2, chainage_or_location = $3,
             number_units = $4, length = $5, width = $6, height_or_depth = $7,
             calculated_qty = $8, formula_template = $9, row_version = $10
         WHERE id = $11
         RETURNING *`,
        [
          sign,
          dto.description !== undefined ? dto.description : existing.description,
          dto.chainageOrLocation !== undefined ? dto.chainageOrLocation : existing.chainage_or_location,
          numUnits,
          length,
          width,
          height,
          calcQty.toFixed(4),
          dto.formulaTemplate !== undefined ? dto.formulaTemplate : existing.formula_template,
          Number(existing.row_version) + 1,
          measId,
        ]
      );

      await this.recalculateBillItemTotals(client, item.id, item.certified_rate, item.previous_qty);
      return updateRes.rows[0];
    });
  }

  /** Deletes a measurement only after validating the caller and current editable revision. */
  async deleteMeasurement(measId: string, rowVersion: number, user: MeasurementUser) {
    this.assertValidRowVersion(rowVersion);

    return this.databaseService.withTransaction(async (client) => {
      const locator = await client.query(
        `SELECT bill_item_id FROM measurements WHERE id = $1`,
        [measId]
      );
      if (locator.rows.length === 0) {
        throw new NotFoundException(`Measurement with ID ${measId} not found`);
      }

      const item = await this.lockAndAuthorizeBillItem(client, locator.rows[0].bill_item_id, user);
      const existingRes = await client.query(
        `SELECT * FROM measurements WHERE id = $1 AND bill_item_id = $2 FOR UPDATE`,
        [measId, item.id]
      );
      if (existingRes.rows.length === 0) {
        throw new NotFoundException(`Measurement with ID ${measId} not found`);
      }
      const existing = existingRes.rows[0];

      if (Number(existing.row_version) !== rowVersion) {
        throw new ConflictException(
          `Concurrent update conflict on measurement ${measId}: Database version is ${existing.row_version}, your version is ${rowVersion}.`
        );
      }

      await client.query(`DELETE FROM measurements WHERE id = $1`, [measId]);
      await this.recalculateBillItemTotals(client, item.id, item.certified_rate, item.previous_qty);
      return { success: true, deletedId: measId };
    });
  }

  /** Locks and authorizes the complete parent chain before any measurement mutation. */
  private async lockAndAuthorizeBillItem(client: any, billItemId: string, user: MeasurementUser) {
    const result = await client.query(
      `SELECT bi.*, br.id AS revision_id, br.status AS revision_status,
              b.id AS bill_id, b.status AS bill_status, b.current_revision_id,
              p.company_id,
              EXISTS (
                SELECT 1 FROM project_users pu
                WHERE pu.project_id = p.id AND pu.user_id = $2
              ) AS is_assigned
       FROM bill_items bi
       JOIN bill_revisions br ON br.id = bi.bill_revision_id
       JOIN bills b ON b.id = br.bill_id
       JOIN projects p ON p.id = b.project_id
       WHERE bi.id = $1
       FOR UPDATE OF b, br, bi`,
      [billItemId, user.userId]
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(`Bill item ${billItemId} not found`);
    }
    const item = result.rows[0];

    if (item.company_id !== user.companyId) {
      throw new ForbiddenException('Access denied: bill belongs to another company');
    }
    if (!item.is_assigned) {
      throw new ForbiddenException('Access denied: you are not assigned to this project');
    }
    if (item.current_revision_id !== item.revision_id) {
      throw new BadRequestException('Measurements can only be changed on the current bill revision.');
    }
    if (item.bill_status !== 'DRAFT' && item.bill_status !== 'RETURNED') {
      throw new BadRequestException(`Cannot edit measurements while bill is ${item.bill_status}.`);
    }
    if (item.revision_status !== 'DRAFT') {
      throw new BadRequestException(
        `Cannot edit measurements while current revision is ${item.revision_status}.`
      );
    }

    return item;
  }

  private assertValidRowVersion(rowVersion: number) {
    if (!Number.isSafeInteger(rowVersion) || rowVersion < 1) {
      throw new BadRequestException('rowVersion must be a positive integer.');
    }
  }

  private async recalculateBillItemTotals(
    client: any,
    billItemId: string,
    certifiedRateStr: string,
    previousQtyStr: string
  ) {
    const sumRes = await client.query(
      `SELECT COALESCE(SUM(calculated_qty), 0) as current_qty
       FROM measurements
       WHERE bill_item_id = $1`,
      [billItemId]
    );

    const currentQty = new Decimal(sumRes.rows[0].current_qty);
    const previousQty = new Decimal(previousQtyStr || 0);
    const cumulativeQty = previousQty.plus(currentQty);
    const certifiedRate = new Decimal(certifiedRateStr || 0);
    const currentAmount = currentQty.mul(certifiedRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    await client.query(
      `UPDATE bill_items
       SET current_qty = $1, cumulative_qty = $2, current_amount = $3
       WHERE id = $4`,
      [currentQty.toFixed(4), cumulativeQty.toFixed(4), currentAmount.toFixed(2), billItemId]
    );
  }
}
