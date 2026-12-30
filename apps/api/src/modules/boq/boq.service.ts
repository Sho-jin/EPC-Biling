import {
  Injectable,
  BadRequestException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as ExcelJS from 'exceljs';
import Decimal from 'decimal.js';

export interface ValidatedBoqItem {
  itemNo: string;
  description: string;
  unit: string;
  contractQty: string;
  rate: string;
  /** Accepted for backwards compatibility; the server always recalculates it. */
  amount: string;
  category?: string;
  isExtraItem?: boolean;
}

export interface BoqPreviewResult {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  items: ValidatedBoqItem[];
  errors: Array<{ row: number; itemNo?: string; error: string }>;
}

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5000;
const MAX_NUMERIC_INTEGER_DIGITS = 14;
const MAX_DECIMAL = new Decimal(`${'9'.repeat(MAX_NUMERIC_INTEGER_DIGITS)}.${'9'.repeat(4)}`);

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const candidate = value as { text?: unknown; result?: unknown; richText?: Array<{ text?: string }> };
    if (candidate.result !== undefined && candidate.result !== null) return String(candidate.result);
    if (typeof candidate.text === 'string') return candidate.text;
    if (Array.isArray(candidate.richText)) return candidate.richText.map((part) => part.text ?? '').join('');
    return '';
  }
  return String(value);
}

function parseNonNegativeDecimal(value: unknown, field: string): Decimal {
  const raw = cellText(value).trim();
  if (!raw) throw new BadRequestException(`${field} is required`);
  let parsed: Decimal;
  try {
    parsed = new Decimal(raw);
  } catch {
    throw new BadRequestException(`${field} must be a valid number`);
  }
  if (!parsed.isFinite() || parsed.isNegative()) {
    throw new BadRequestException(`${field} must be a finite, non-negative number`);
  }
  if (parsed.gt(MAX_DECIMAL)) {
    throw new BadRequestException(`${field} exceeds the supported numeric range`);
  }
  if (parsed.decimalPlaces() > 4) {
    throw new BadRequestException(`${field} supports at most 4 decimal places`);
  }
  return parsed;
}

@Injectable()
export class BoqService {
  private readonly logger = new Logger(BoqService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  private async assertContractBelongsToProject(
    client: { query: (sql: string, values?: unknown[]) => Promise<any> },
    projectId: string,
    contractId: string,
    lock = false,
  ): Promise<void> {
    const result = await client.query(
      `SELECT id FROM contracts WHERE id = $1 AND project_id = $2${lock ? ' FOR UPDATE' : ''}`,
      [contractId, projectId],
    );
    if (!result.rows[0]) {
      throw new NotFoundException('Contract not found in the specified project');
    }
  }

  async previewExcel(
    projectId: string,
    contractId: string,
    buffer: Buffer,
  ): Promise<BoqPreviewResult> {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new BadRequestException('Excel file is empty or invalid');
    }
    if (buffer.length > MAX_IMPORT_BYTES) {
      throw new BadRequestException('Excel file must not exceed 10 MB');
    }

    await this.assertContractBelongsToProject(
      this.databaseService.getPool(),
      projectId,
      contractId,
    );

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(
        buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]
      );
    } catch {
      throw new BadRequestException('Unable to read Excel workbook; upload a valid .xlsx file');
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new BadRequestException('Excel workbook has no sheets');
    if (worksheet.rowCount > MAX_IMPORT_ROWS + 5) {
      throw new BadRequestException(`Excel worksheet must not exceed ${MAX_IMPORT_ROWS} data rows`);
    }

    const items: ValidatedBoqItem[] = [];
    const errors: Array<{ row: number; itemNo?: string; error: string }> = [];
    const seenItemNos = new Set<string>();
    let headerRowIdx = 1;
    let colMap: Record<string, number> = {};

    for (let r = 1; r <= Math.min(5, worksheet.rowCount); r++) {
      const row = worksheet.getRow(r);
      const tempMap: Record<string, number> = {};
      row.eachCell((cell, colNumber) => {
        const val = cellText(cell.value).trim().toLowerCase();
        if (val.includes('item') || val === 'sl no') tempMap.itemNo = colNumber;
        else if (val.includes('desc') || val.includes('particular')) tempMap.description = colNumber;
        else if (val === 'unit' || val.includes('uom')) tempMap.unit = colNumber;
        else if (val.includes('qty') || val.includes('quantity')) tempMap.qty = colNumber;
        else if (val.includes('rate') || val.includes('price')) tempMap.rate = colNumber;
        else if (val.includes('cat') || val.includes('group')) tempMap.category = colNumber;
      });
      if (tempMap.itemNo && tempMap.qty && tempMap.rate) {
        headerRowIdx = r;
        colMap = tempMap;
        break;
      }
    }

    if (!colMap.itemNo) colMap.itemNo = 1;
    if (!colMap.description) colMap.description = 2;
    if (!colMap.unit) colMap.unit = 3;
    if (!colMap.qty) colMap.qty = 4;
    if (!colMap.rate) colMap.rate = 5;

    let totalRows = 0;
    for (let r = headerRowIdx + 1; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      const itemNo = cellText(row.getCell(colMap.itemNo).value).trim();
      if (!itemNo) continue;
      totalRows++;
      if (totalRows > MAX_IMPORT_ROWS) {
        throw new BadRequestException(`Excel worksheet must not exceed ${MAX_IMPORT_ROWS} data rows`);
      }

      const normalizedItemNo = itemNo.toLocaleLowerCase();
      const description = cellText(row.getCell(colMap.description).value).trim();
      const unit = cellText(row.getCell(colMap.unit).value).trim() || 'Nos';
      const categoryRaw = colMap.category ? cellText(row.getCell(colMap.category).value).trim() : '';
      const category = categoryRaw || 'General';

      if (itemNo.length > 50) {
        errors.push({ row: r, itemNo, error: 'Item number must not exceed 50 characters' });
        continue;
      }
      if (seenItemNos.has(normalizedItemNo)) {
        errors.push({ row: r, itemNo, error: `Duplicate item number '${itemNo}' found in spreadsheet` });
        continue;
      }
      seenItemNos.add(normalizedItemNo);
      if (!description) {
        errors.push({ row: r, itemNo, error: 'Description is required' });
        continue;
      }
      if (!unit || unit.length > 30) {
        errors.push({ row: r, itemNo, error: 'Unit is required and must not exceed 30 characters' });
        continue;
      }
      if (category.length > 100) {
        errors.push({ row: r, itemNo, error: 'Category must not exceed 100 characters' });
        continue;
      }

      try {
        const contractQty = parseNonNegativeDecimal(row.getCell(colMap.qty).value, 'Quantity');
        const rate = parseNonNegativeDecimal(row.getCell(colMap.rate).value, 'Rate');
        const amount = contractQty.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        if (amount.gt(new Decimal('9999999999999999.99'))) {
          throw new BadRequestException('Calculated amount exceeds the supported numeric range');
        }
        items.push({
          itemNo,
          description,
          unit,
          contractQty: contractQty.toFixed(4),
          rate: rate.toFixed(4),
          amount: amount.toFixed(2),
          category,
          isExtraItem: false,
        });
      } catch (error) {
        errors.push({
          row: r,
          itemNo,
          error: error instanceof Error ? error.message : 'Invalid quantity or rate',
        });
      }
    }

    return { totalRows, validCount: items.length, invalidCount: errors.length, items, errors };
  }

  async commitExcel(projectId: string, contractId: string, items: ValidatedBoqItem[]) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('No valid BOQ items to commit');
    }
    if (items.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`A BOQ import must not exceed ${MAX_IMPORT_ROWS} items`);
    }

    const normalizedItems = items.map((item, index) => {
      if (!item || typeof item !== 'object') {
        throw new BadRequestException(`BOQ item at position ${index + 1} is invalid`);
      }
      const itemNo = typeof item.itemNo === 'string' ? item.itemNo.trim() : '';
      const description = typeof item.description === 'string' ? item.description.trim() : '';
      const unit = typeof item.unit === 'string' ? item.unit.trim() : '';
      if (
        item.category !== undefined &&
        item.category !== null &&
        typeof item.category !== 'string'
      ) {
        throw new BadRequestException(`Category must be a string for item at position ${index + 1}`);
      }
      const category = typeof item.category === 'string' ? item.category.trim() : null;
      if (!itemNo || itemNo.length > 50) {
        throw new BadRequestException(`Item number at position ${index + 1} is required and must not exceed 50 characters`);
      }
      if (!description) throw new BadRequestException(`Description is required for item ${itemNo}`);
      if (!unit || unit.length > 30) throw new BadRequestException(`Unit is invalid for item ${itemNo}`);
      if (category !== null && category.length > 100) {
        throw new BadRequestException(`Category must not exceed 100 characters for item ${itemNo}`);
      }
      if (item.isExtraItem !== undefined && typeof item.isExtraItem !== 'boolean') {
        throw new BadRequestException(`isExtraItem must be boolean for item ${itemNo}`);
      }
      const contractQty = parseNonNegativeDecimal(item.contractQty, `Quantity for item ${itemNo}`);
      const rate = parseNonNegativeDecimal(item.rate, `Rate for item ${itemNo}`);
      const amount = contractQty.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      if (amount.gt(new Decimal('9999999999999999.99'))) {
        throw new BadRequestException(`Calculated amount exceeds the supported numeric range for item ${itemNo}`);
      }
      return {
        itemNo,
        normalizedItemNo: itemNo.toLocaleLowerCase(),
        description,
        unit,
        category,
        contractQty: contractQty.toFixed(4),
        rate: rate.toFixed(4),
        amount: amount.toFixed(2),
        isExtraItem: item.isExtraItem ?? false,
      };
    });

    const seen = new Set<string>();
    for (const item of normalizedItems) {
      if (seen.has(item.normalizedItemNo)) {
        throw new BadRequestException(`Duplicate item number '${item.itemNo}' in BOQ import`);
      }
      seen.add(item.normalizedItemNo);
    }

    return this.databaseService.withTransaction(async (client) => {
      // Locking the parent contract serializes version allocation for this contract.
      await this.assertContractBelongsToProject(client, projectId, contractId, true);
      const vRes = await client.query(
        `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
         FROM boq_items WHERE contract_id = $1`,
        [contractId],
      );
      const version = Number(vRes.rows[0]?.next_version ?? 1);
      if (!Number.isSafeInteger(version) || version < 1) {
        throw new BadRequestException('Unable to allocate the next BOQ version');
      }

      const inserted = [];
      for (const item of normalizedItems) {
        const result = await client.query(
          `INSERT INTO boq_items (
            contract_id, item_no, description, category, unit,
            contract_qty, rate, amount, version, is_extra_item
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING *`,
          [
            contractId, item.itemNo, item.description, item.category,
            item.unit, item.contractQty, item.rate, item.amount,
            version, item.isExtraItem,
          ],
        );
        inserted.push(result.rows[0]);
      }

      this.logger.log(`Committed ${inserted.length} BOQ items for contract ${contractId} at version ${version}`);
      return { version, count: inserted.length, items: inserted };
    });
  }

  async getCumulativeTracking(projectId: string, contractId: string) {
    const client = this.databaseService.getPool();
    await this.assertContractBelongsToProject(client, projectId, contractId);
    const query = `
      SELECT
        b.id, b.item_no, b.description, b.unit, b.rate, b.contract_qty,
        COALESCE(SUM(CASE WHEN bills.status IN (
          'APPROVED', 'READY_FOR_SUBMISSION', 'SUBMITTED_TO_DEPARTMENT',
          'PAYMENT_PENDING', 'PARTIALLY_PAID', 'PAID'
        ) THEN bi.current_qty ELSE 0 END), 0) AS previous_cumulative_qty,
        COALESCE(SUM(CASE WHEN bills.status IN ('DRAFT', 'SUBMITTED')
          THEN bi.current_qty ELSE 0 END), 0) AS current_billed_qty
      FROM boq_items b
      LEFT JOIN bill_items bi ON b.id = bi.boq_item_id
      LEFT JOIN bill_revisions br ON bi.bill_revision_id = br.id
      LEFT JOIN bills ON br.bill_id = bills.id
      WHERE b.contract_id = $1
      GROUP BY b.id, b.item_no, b.description, b.unit, b.rate, b.contract_qty
      ORDER BY b.item_no ASC
    `;
    const result = await client.query(query, [contractId]);

    return result.rows.map((row) => {
      const contractQty = new Decimal(row.contract_qty);
      const prevQty = new Decimal(row.previous_cumulative_qty);
      const currQty = new Decimal(row.current_billed_qty);
      const cumulativeQty = prevQty.plus(currQty);
      const excessQty = Decimal.max(0, cumulativeQty.minus(contractQty));
      return {
        boqItemId: row.id,
        itemNo: row.item_no,
        description: row.description,
        unit: row.unit,
        rate: new Decimal(row.rate).toFixed(4),
        contractQty: contractQty.toFixed(4),
        previousCumulativeQty: prevQty.toFixed(4),
        currentBilledQty: currQty.toFixed(4),
        cumulativeQty: cumulativeQty.toFixed(4),
        excessQty: excessQty.toFixed(4),
        hasExcess: excessQty.gt(0),
      };
    });
  }
}
