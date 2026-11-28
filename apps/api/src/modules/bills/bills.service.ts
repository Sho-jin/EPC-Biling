import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { BillSequencesService } from './bill-sequences.service';
import { CalculationsService } from '../calculations/calculations.service';
import { BillStatus, BillType, DeductionRuleInput } from '@epc-billflow/shared';

export interface CreateBillDto {
  projectId: string;
  contractId: string;
  billType: BillType;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  billDate: string;
}

@Injectable()
export class BillsService {
  private readonly logger = new Logger(BillsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly billSequencesService: BillSequencesService,
    private readonly calculationsService: CalculationsService
  ) {}

  /**
   * Concurrency-safe creation of new Bill Draft.
   * Acquires row-level sequence lock and clones BOQ items into Revision 0.
   */
  async createDraftBill(dto: CreateBillDto, user: { userId: string }) {
    // 1. Acquire concurrency-safe sequential bill number
    const { formattedBillNumber } = await this.billSequencesService.acquireNextBillNumber(
      dto.projectId,
      dto.contractId,
      dto.billType
    );

    return this.databaseService.withTransaction(async (client) => {
      // 2. Insert Bill header
      const billRes = await client.query(
        `INSERT INTO bills (
          project_id, contract_id, bill_type, bill_number, status,
          billing_period_start, billing_period_end, bill_date, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *`,
        [
          dto.projectId,
          dto.contractId,
          dto.billType,
          formattedBillNumber,
          BillStatus.DRAFT,
          dto.billingPeriodStart,
          dto.billingPeriodEnd,
          dto.billDate,
          user.userId,
        ]
      );
      const bill = billRes.rows[0];

      // 3. Insert initial Revision 0
      const revRes = await client.query(
        `INSERT INTO bill_revisions (
          bill_id, revision_number, status, submitted_by
        ) VALUES ($1, 0, $2, $3)
        RETURNING *`,
        [bill.id, BillStatus.DRAFT, user.userId]
      );
      const revision = revRes.rows[0];

      // Point bill to current revision
      await client.query(`UPDATE bills SET current_revision_id = $1 WHERE id = $2`, [
        revision.id,
        bill.id,
      ]);
      bill.current_revision_id = revision.id;

      // 4. Clone contract BOQ items into Revision 0 bill_items
      const boqRes = await client.query(
        `SELECT b.*,
          COALESCE((
            SELECT SUM(bi.current_qty)
            FROM bill_items bi
            JOIN bill_revisions br ON bi.bill_revision_id = br.id
            JOIN bills prior_bills ON br.bill_id = prior_bills.id
            WHERE bi.boq_item_id = b.id
              AND prior_bills.contract_id = b.contract_id
              AND prior_bills.status IN ('APPROVED', 'READY_FOR_SUBMISSION', 'SUBMITTED_TO_DEPARTMENT', 'PAYMENT_PENDING', 'PARTIALLY_PAID', 'PAID')
          ), 0) as prior_approved_qty
        FROM boq_items b
        WHERE b.contract_id = $1
        ORDER BY b.item_no ASC`,
        [dto.contractId]
      );

      const createdItems = [];
      for (const boq of boqRes.rows) {
        const itemRes = await client.query(
          `INSERT INTO bill_items (
            bill_revision_id, boq_item_id, snapshot_item_no, snapshot_desc,
            snapshot_unit, contract_rate, part_rate_pct, certified_rate,
            previous_qty, current_qty, cumulative_qty, current_amount
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $9, 0)
          RETURNING *`,
          [
            revision.id,
            boq.id,
            boq.item_no,
            boq.description,
            boq.unit,
            boq.rate,
            100.0, // default 100% part rate
            boq.rate,
            boq.prior_approved_qty,
          ]
        );
        createdItems.push(itemRes.rows[0]);
      }

      // Record audit log
      await client.query(
        `INSERT INTO audit_logs (table_name, record_id, action, new_values, user_id)
         VALUES ('bills', $1, 'BILL_CREATED', $2, $3)`,
        [bill.id, JSON.stringify({ billNumber: formattedBillNumber, revisionNumber: 0 }), user.userId]
      );

      return {
        bill,
        revision,
        itemsCount: createdItems.length,
      };
    });
  }

  /**
   * Retrieves complete bill details including current revision, items, and measurements
   */
  async getBillDetails(billId: string) {
    const client = this.databaseService.getPool();
    const billRes = await client.query(`SELECT * FROM bills WHERE id = $1`, [billId]);
    if (billRes.rows.length === 0) {
      throw new NotFoundException(`Bill with ID ${billId} not found`);
    }
    const bill = billRes.rows[0];

    const revRes = await client.query(`SELECT * FROM bill_revisions WHERE id = $1`, [
      bill.current_revision_id,
    ]);
    const currentRevision = revRes.rows[0];

    const itemsRes = await client.query(
      `SELECT bi.*, 
        COALESCE(
          json_agg(m.*) FILTER (WHERE m.id IS NOT NULL), '[]'
        ) as measurements
       FROM bill_items bi
       LEFT JOIN measurements m ON bi.id = m.bill_item_id
       WHERE bi.bill_revision_id = $1
       GROUP BY bi.id
       ORDER BY bi.snapshot_item_no ASC`,
      [currentRevision.id]
    );

    return {
      bill,
      currentRevision,
      items: itemsRes.rows,
    };
  }

  /**
   * Submits a bill with Idempotency-Key support and server-side calculation snapshot freezing
   */
  async submitBill(billId: string, idempotencyKey?: string, user?: { userId: string }) {
    const pool = this.databaseService.getPool();

    // 1. Check Idempotency Key
    if (idempotencyKey && user) {
      const existing = await pool.query(
        `SELECT response_status, response_body FROM idempotency_keys WHERE key = $1 AND user_id = $2`,
        [idempotencyKey, user.userId]
      );
      if (existing.rows.length > 0) {
        this.logger.log(`Idempotency cache hit for key: ${idempotencyKey}`);
        return existing.rows[0].response_body;
      }
    }

    const result = await this.databaseService.withTransaction(async (client) => {
      // 2. Fetch bill and revision
      const bRes = await client.query(`SELECT * FROM bills WHERE id = $1 FOR UPDATE`, [billId]);
      if (bRes.rows.length === 0) {
        throw new NotFoundException(`Bill with ID ${billId} not found`);
      }
      const bill = bRes.rows[0];

      if (bill.status !== BillStatus.DRAFT && bill.status !== BillStatus.RETURNED) {
        throw new BadRequestException(
          `Cannot submit bill in state '${bill.status}'. Allowed states: DRAFT, RETURNED`
        );
      }

      const revRes = await client.query(`SELECT * FROM bill_revisions WHERE id = $1`, [
        bill.current_revision_id,
      ]);
      const revision = revRes.rows[0];

      // 3. Load bill items
      const itemsRes = await client.query(
        `SELECT bi.*, b.item_no
         FROM bill_items bi
         JOIN boq_items b ON bi.boq_item_id = b.id
         WHERE bi.bill_revision_id = $1`,
        [revision.id]
      );

      // 4. Load contract deduction rules
      const rulesRes = await client.query(
        `SELECT * FROM deduction_rules 
         WHERE contract_id = $1 AND is_active = TRUE 
         ORDER BY execution_order ASC`,
        [bill.contract_id]
      );

      const deductionRules: DeductionRuleInput[] = rulesRes.rows.map((r) => ({
        id: r.id,
        ruleCode: r.rule_code,
        label: r.label,
        entryCategory: r.entry_category,
        baseSource: r.base_source,
        calcMethod: r.calc_method,
        rateOrAmount: Number(r.rate_or_amount),
        maxCapPct: r.max_cap_pct ? Number(r.max_cap_pct) : null,
        maxCapAmount: r.max_cap_amount ? Number(r.max_cap_amount) : null,
        executionOrder: r.execution_order,
        isActive: r.is_active,
      }));

      // 5. Compute server-side 8-stage calculations snapshot
      const calcResult = this.calculationsService.calculateBill({
        billType: bill.bill_type,
        items: itemsRes.rows.map((i) => ({
          id: i.boq_item_id,
          itemNo: i.snapshot_item_no,
          unit: i.snapshot_unit,
          contractRate: Number(i.contract_rate),
          partRatePct: Number(i.part_rate_pct),
          measurementsTotalQty: Number(i.current_qty),
          previousCumulativeQty: Number(i.previous_qty),
        })),
        deductionRules,
        approvedExtraItemsAmount: 0,
        preTaxAdjustmentsAmount: 0,
      });

      // 6. Update revision status and store frozen calculation snapshot
      await client.query(
        `UPDATE bill_revisions
         SET status = $1, calculation_snapshot = $2, submitted_by = $3, submitted_at = NOW()
         WHERE id = $4`,
        [BillStatus.SUBMITTED, JSON.stringify(calcResult), user?.userId || null, revision.id]
      );

      // 7. Transition bill status to SUBMITTED
      const updatedBillRes = await client.query(
        `UPDATE bills
         SET status = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [BillStatus.SUBMITTED, bill.id]
      );
      const updatedBill = updatedBillRes.rows[0];

      // 8. Record audit log
      await client.query(
        `INSERT INTO audit_logs (table_name, record_id, action, new_values, user_id)
         VALUES ('bills', $1, 'BILL_SUBMITTED', $2, $3)`,
        [bill.id, JSON.stringify({ netPayable: calcResult.netPayableAmount, status: BillStatus.SUBMITTED }), user?.userId || null]
      );

      const responsePayload = {
        bill: updatedBill,
        calculationSnapshot: calcResult,
      };

      // 9. Cache idempotency key if present
      if (idempotencyKey && user) {
        await client.query(
          `INSERT INTO idempotency_keys (key, user_id, endpoint, response_status, response_body)
           VALUES ($1, $2, '/bills/submit', 200, $3)
           ON CONFLICT (key) DO NOTHING`,
          [idempotencyKey, user.userId, JSON.stringify(responsePayload)]
        );
      }

      return responsePayload;
    });

    return result;
  }
}
