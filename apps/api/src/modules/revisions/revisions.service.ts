import { Injectable, NotFoundException, ConflictException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { BillStatus } from '@epc-billflow/shared';
import Decimal from 'decimal.js';
import { PoolClient } from 'pg';

export interface ItemFieldDiff {
  boqItemId: string;
  itemNo: string;
  description: string;
  oldPartRatePct: string;
  newPartRatePct: string;
  oldQty: string;
  newQty: string;
  oldAmount: string;
  newAmount: string;
  hasChanges: boolean;
}

@Injectable()
export class RevisionsService {
  private readonly logger = new Logger(RevisionsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Clones Revision N into editable Revision N+1 per SRS FR-REV-001.
   * Clones bill items and their row-level measurements while preserving historical snapshot.
   */
  async cloneToNextRevision(
    currentRevisionId: string,
    correctionNote: string,
    user: { userId: string }
  ) {
    return this.databaseService.withTransaction((client) =>
      this.cloneToNextRevisionInTransaction(client, currentRevisionId, correctionNote, user)
    );
  }

  /**
   * Clone a returned current revision using a caller-owned transaction.
   * This method locks and validates the parent bill and source revision before
   * creating the next editable draft. The caller owns transaction commit/rollback.
   */
  async cloneToNextRevisionInTransaction(
    client: PoolClient,
    currentRevisionId: string,
    correctionNote: string,
    user: { userId: string }
  ) {
    // Resolve the parent bill, then lock bill before revision to keep a
    // consistent lock order with the approval workflow.
    const locatorRes = await client.query(
      `SELECT bill_id FROM bill_revisions WHERE id = $1`,
      [currentRevisionId]
    );
    if (locatorRes.rows.length === 0) {
      throw new NotFoundException(`Revision ${currentRevisionId} not found`);
    }
    const billId = locatorRes.rows[0].bill_id;

    const billRes = await client.query(
      `SELECT id, current_revision_id, status
       FROM bills
       WHERE id = $1
       FOR UPDATE`,
      [billId]
    );
    if (billRes.rows.length === 0) {
      throw new NotFoundException(`Bill ${billId} not found`);
    }
    const bill = billRes.rows[0];

    const revRes = await client.query(
      `SELECT * FROM bill_revisions WHERE id = $1 AND bill_id = $2 FOR UPDATE`,
      [currentRevisionId, billId]
    );
    if (revRes.rows.length === 0) {
      throw new NotFoundException(`Revision ${currentRevisionId} not found`);
    }
    const currentRev = revRes.rows[0];

    if (bill.current_revision_id !== currentRev.id) {
      throw new ConflictException(
        'Cannot create a revision from a revision that is no longer current'
      );
    }
    if (bill.status !== BillStatus.RETURNED || currentRev.status !== BillStatus.RETURNED) {
      throw new ConflictException(
        'A new revision can only be created from a returned bill revision'
      );
    }

    const nextRevNumber = currentRev.revision_number + 1;

    // 2. Insert new Revision N+1
    const newRevRes = await client.query(
      `INSERT INTO bill_revisions (
        bill_id, revision_number, status, correction_note, submitted_by
      ) VALUES ($1, $2, $3, $4, $5)
      RETURNING *`,
      [currentRev.bill_id, nextRevNumber, BillStatus.DRAFT, correctionNote, user.userId]
    );
    const newRev = newRevRes.rows[0];

    // Point parent bill to the newly created editable revision
    await client.query(`UPDATE bills SET current_revision_id = $1 WHERE id = $2`, [
      newRev.id,
      currentRev.bill_id,
    ]);

    // 3. Fetch all bill items from Revision N
    const itemsRes = await client.query(
      `SELECT * FROM bill_items WHERE bill_revision_id = $1 ORDER BY snapshot_item_no ASC`,
      [currentRev.id]
    );

    let clonedMeasurementsCount = 0;

    // 4. Clone items & measurements into Revision N+1
    for (const oldItem of itemsRes.rows) {
      const newItemRes = await client.query(
        `INSERT INTO bill_items (
          bill_revision_id, boq_item_id, snapshot_item_no, snapshot_desc,
          snapshot_unit, contract_rate, part_rate_pct, certified_rate,
          previous_qty, current_qty, cumulative_qty, current_amount
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING id`,
        [
          newRev.id,
          oldItem.boq_item_id,
          oldItem.snapshot_item_no,
          oldItem.snapshot_desc,
          oldItem.snapshot_unit,
          oldItem.contract_rate,
          oldItem.part_rate_pct,
          oldItem.certified_rate,
          oldItem.previous_qty,
          oldItem.current_qty,
          oldItem.cumulative_qty,
          oldItem.current_amount,
        ]
      );
      const newItemId = newItemRes.rows[0].id;

      // Clone measurements for this item
      const measRes = await client.query(
        `SELECT * FROM measurements WHERE bill_item_id = $1`,
        [oldItem.id]
      );

      for (const oldMeas of measRes.rows) {
        await client.query(
          `INSERT INTO measurements (
            bill_item_id, sign, description, chainage_or_location,
            number_units, length, width, height_or_depth, calculated_qty,
            formula_template, row_version, created_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11)`,
          [
            newItemId,
            oldMeas.sign,
            oldMeas.description,
            oldMeas.chainage_or_location,
            oldMeas.number_units,
            oldMeas.length,
            oldMeas.width,
            oldMeas.height_or_depth,
            oldMeas.calculated_qty,
            oldMeas.formula_template,
            user.userId,
          ]
        );
        clonedMeasurementsCount++;
      }
    }

    this.logger.log(
      `Cloned Revision ${currentRev.revision_number} -> ${nextRevNumber} (Bill ${currentRev.bill_id}): ${itemsRes.rows.length} items, ${clonedMeasurementsCount} measurements`
    );

    return {
      previousRevision: currentRev,
      newRevision: newRev,
      clonedItemsCount: itemsRes.rows.length,
      clonedMeasurementsCount,
    };
  }
  /**
   * Computes SQL field-level diff between two revisions
   */
  async diffRevisions(revAId: string, revBId: string): Promise<ItemFieldDiff[]> {
    const client = this.databaseService.getPool();
    const query = `
      SELECT
        COALESCE(a.boq_item_id, b.boq_item_id) as boq_item_id,
        COALESCE(a.snapshot_item_no, b.snapshot_item_no) as item_no,
        COALESCE(a.snapshot_desc, b.snapshot_desc) as description,
        COALESCE(a.part_rate_pct, 100.0) as old_part_rate_pct,
        COALESCE(b.part_rate_pct, 100.0) as new_part_rate_pct,
        COALESCE(a.current_qty, 0) as old_qty,
        COALESCE(b.current_qty, 0) as new_qty,
        COALESCE(a.current_amount, 0) as old_amount,
        COALESCE(b.current_amount, 0) as new_amount
      FROM (SELECT * FROM bill_items WHERE bill_revision_id = $1) a
      FULL OUTER JOIN (SELECT * FROM bill_items WHERE bill_revision_id = $2) b
        ON a.boq_item_id = b.boq_item_id
      ORDER BY item_no ASC
    `;
    const res = await client.query(query, [revAId, revBId]);

    return res.rows.map((row) => {
      const oldQty = new Decimal(row.old_qty);
      const newQty = new Decimal(row.new_qty);
      const oldAmt = new Decimal(row.old_amount);
      const newAmt = new Decimal(row.new_amount);
      const oldPr = new Decimal(row.old_part_rate_pct);
      const newPr = new Decimal(row.new_part_rate_pct);

      const hasChanges =
        !oldQty.equals(newQty) ||
        !oldAmt.equals(newAmt) ||
        !oldPr.equals(newPr);

      return {
        boqItemId: row.boq_item_id,
        itemNo: row.item_no,
        description: row.description,
        oldPartRatePct: oldPr.toFixed(4),
        newPartRatePct: newPr.toFixed(4),
        oldQty: oldQty.toFixed(4),
        newQty: newQty.toFixed(4),
        oldAmount: oldAmt.toFixed(2),
        newAmount: newAmt.toFixed(2),
        hasChanges,
      };
    });
  }
}
