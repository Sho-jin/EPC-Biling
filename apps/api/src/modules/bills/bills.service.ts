import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { BillSequencesService } from './bill-sequences.service';
import { CalculationsService } from '../calculations/calculations.service';
import { RevisionsService } from '../revisions/revisions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BillStatus, BillType, DeductionRuleInput, UserRole } from '@epc-billflow/shared';
import Decimal from 'decimal.js';
import * as ExcelJS from 'exceljs';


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
    private readonly calculationsService: CalculationsService,
    @Optional() private readonly revisionsService?: RevisionsService
  ) {}

  /**
   * Concurrency-safe creation of new Bill Draft.
   * Acquires row-level sequence lock and clones BOQ items into Revision 0.
   */
  async createDraftBill(
    dto: CreateBillDto,
    user: { userId: string; companyId: string; role: string }
  ) {
    // Validate project, contract, tenant and project assignment before allocating a bill number.
    const pool = this.databaseService.getPool();
    const scope = await pool.query(
      `SELECT p.id AS project_id, p.company_id, c.id AS contract_id
       FROM projects p
       JOIN contracts c ON c.project_id = p.id
       WHERE p.id = $1 AND c.id = $2
       LIMIT 1`,
      [dto.projectId, dto.contractId]
    );
    if (scope.rows.length === 0) {
      throw new NotFoundException('Project or contract not found for the supplied combination');
    }
    const project = scope.rows[0];
    if (user.role !== UserRole.SYSTEM_ADMIN && project.company_id !== user.companyId) {
      throw new ForbiddenException('Cannot create a bill for another company');
    }
    if (
      user.role !== UserRole.SYSTEM_ADMIN &&
      user.role !== UserRole.COMPANY_ADMIN &&
      user.role !== UserRole.HQ_APPROVER
    ) {
      const assignment = await pool.query(
        `SELECT 1 FROM project_users WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
        [dto.projectId, user.userId]
      );
      if (assignment.rows.length === 0) {
        throw new ForbiddenException('You are not assigned to this project');
      }
    }

    // 1. Acquire concurrency-safe sequential bill number only after scope validation.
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
   * Updates the certified part-rate on a bill item in the current editable revision.
   * All monetary values are recalculated server-side using Decimal.
   */
  async updateBillItemPartRate(billId: string, billItemId: string, partRatePct: number, user: { userId: string }) {
    if (partRatePct === undefined || partRatePct === null || !Number.isFinite(Number(partRatePct))) {
      throw new BadRequestException('partRatePct must be a valid number.');
    }
    const pct = new Decimal(partRatePct);
    if (!pct.isFinite() || pct.lt(0) || pct.gt(100)) {
      throw new BadRequestException('partRatePct must be a number between 0 and 100.');
    }

    return this.databaseService.withTransaction(async (client) => {
      const itemRes = await client.query(
        `SELECT bi.*, b.status AS bill_status, b.current_revision_id, br.id AS revision_id
         FROM bill_items bi
         JOIN bill_revisions br ON br.id = bi.bill_revision_id
         JOIN bills b ON b.id = br.bill_id
         WHERE b.id = $1 AND bi.id = $2 AND br.id = b.current_revision_id
         FOR UPDATE OF b, bi`,
        [billId, billItemId]
      );
      if (itemRes.rows.length === 0) throw new NotFoundException('Bill item not found in the current bill revision.');
      const item = itemRes.rows[0];
      if (![BillStatus.DRAFT, BillStatus.RETURNED].includes(item.bill_status)) {
        throw new BadRequestException(`Cannot edit a bill item while bill is ${item.bill_status}.`);
      }

      const certifiedRate = new Decimal(item.contract_rate).mul(pct).div(100);
      const currentAmount = new Decimal(item.current_qty || 0).mul(certifiedRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const updated = await client.query(
        `UPDATE bill_items
         SET part_rate_pct = $1, certified_rate = $2, current_amount = $3
         WHERE id = $4 RETURNING *`,
        [pct.toFixed(4), certifiedRate.toFixed(4), currentAmount.toFixed(2), billItemId]
      );
      await client.query(
        `INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, user_id)
         VALUES ('bill_items', $1, 'PART_RATE_UPDATED', $2, $3, $4)`,
        [billItemId, JSON.stringify({ partRatePct: item.part_rate_pct, certifiedRate: item.certified_rate }), JSON.stringify({ partRatePct: pct.toFixed(4), certifiedRate: certifiedRate.toFixed(4) }), user.userId]
      );
      return updated.rows[0];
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
      const bRes = await client.query(`SELECT b.*, p.company_id FROM bills b JOIN projects p ON p.id = b.project_id WHERE b.id = $1 FOR UPDATE OF b`, [billId]);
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

      // Never submit a bill whose displayed/local MB quantities were not persisted on the server.
      const reconciliation = await client.query(
        `SELECT bi.id, bi.current_qty,
                COALESCE(SUM(m.calculated_qty), 0) AS measured_qty
         FROM bill_items bi
         LEFT JOIN measurements m ON m.bill_item_id = bi.id
         WHERE bi.bill_revision_id = $1
         GROUP BY bi.id, bi.current_qty`,
        [revision.id]
      );
      const hasPositiveQuantity = reconciliation.rows.some((row) => new Decimal(row.measured_qty).gt(0));
      if (!hasPositiveQuantity) {
        throw new BadRequestException('Cannot submit this bill: no server-saved measurement quantities were found.');
      }
      const inconsistentItem = reconciliation.rows.find((row) =>
        new Decimal(row.current_qty || 0).minus(row.measured_qty || 0).abs().gt('0.0001')
      );
      if (inconsistentItem) {
        throw new BadRequestException(`Cannot submit this bill: measurement totals do not reconcile for bill item ${inconsistentItem.id}. Reload the Measurement Book and try again.`);
      }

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
      if (user?.userId) {
        await NotificationsService.enqueueInTransaction(client, {
          companyId: bill.company_id, projectId: bill.project_id, actorUserId: user.userId,
          eventType: 'BILL_SUBMITTED', entityType: 'BILL', entityId: bill.id,
          dedupeKey: `BILL_SUBMITTED:${bill.id}:${revision.id}`,
          title: `Bill ${bill.bill_number} submitted for review`,
          message: `Revision ${revision.revision_number} has been submitted for approval.`,
          actionUrl: `/bills/${bill.id}`,
        });
      }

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

  /**
   * Lists bills with optional status filter
   */
  async listBills(status: string | undefined, user: { userId: string; companyId: string; role: string }) {
    const pool = this.databaseService.getPool();
    const params: any[] = [];
    const conditions: string[] = [];

    if (user.role !== UserRole.SYSTEM_ADMIN) {
      params.push(user.companyId);
      conditions.push(`p.company_id = $${params.length}`);
    }

    if (
      user.role !== UserRole.SYSTEM_ADMIN &&
      user.role !== UserRole.COMPANY_ADMIN &&
      user.role !== UserRole.HQ_APPROVER
    ) {
      params.push(user.userId);
      conditions.push(`EXISTS (
        SELECT 1 FROM project_users pu
        WHERE pu.project_id = b.project_id AND pu.user_id = $${params.length}
      )`);
    }

    if (status) {
      params.push(status);
      conditions.push(`b.status = $${params.length}`);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT
        b.*,
        p.name AS project_name,
        p.project_code,
        c.contract_no,
        u.full_name AS created_by_name,
        br.revision_number,
        br.correction_note,
        br.calculation_snapshot
      FROM bills b
      LEFT JOIN projects p ON b.project_id = p.id
      LEFT JOIN contracts c ON b.contract_id = c.id
      LEFT JOIN users u ON b.created_by = u.id
      LEFT JOIN bill_revisions br ON b.current_revision_id = br.id
      ${whereClause}
      ORDER BY b.updated_at DESC
    `;
    const res = await pool.query(query, params);
    return res.rows;
  }

  /**
   * Lists all revisions for a bill
   */
  async getBillRevisions(billId: string) {
    const pool = this.databaseService.getPool();
    const res = await pool.query(
      `SELECT br.*, u.full_name AS submitted_by_name
       FROM bill_revisions br
       LEFT JOIN users u ON br.submitted_by = u.id
       WHERE br.bill_id = $1
       ORDER BY br.revision_number ASC`,
      [billId]
    );
    return res.rows;
  }



  /**
   * Exports bill abstract & itemized measurement book as an Excel (.xlsx) workbook
   */
  async exportBillExcel(billId: string): Promise<{ buffer: Buffer; filename: string }> {
    const details = await this.getBillDetails(billId);
    const { bill, currentRevision, items } = details;
    const snapshot = currentRevision?.calculation_snapshot || {};

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'EPC BillFlow';
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet('RA Bill Abstract');
    summarySheet.columns = [
      { header: 'Field', key: 'field', width: 36 },
      { header: 'Value', key: 'value', width: 42 },
    ];
    summarySheet.addRows([
      { field: 'Bill Number', value: bill.bill_number },
      { field: 'Bill Type', value: bill.bill_type },
      { field: 'Status', value: bill.status },
      { field: 'Revision', value: `Rev ${currentRevision?.revision_number ?? 0}` },
      { field: 'Period', value: `${bill.billing_period_start} to ${bill.billing_period_end}` },
      { field: 'Bill Date', value: String(bill.bill_date) },
      { field: 'Work Value (Pre-GST)', value: snapshot.workValuePreGst || '0.00' },
      { field: 'Output GST', value: snapshot.outputGstAmount || '0.00' },
      { field: 'Gross Bill Amount', value: snapshot.grossBillAmount || '0.00' },
      { field: 'Total Deductions', value: snapshot.totalDeductions || '0.00' },
      { field: 'Net Payable Amount', value: snapshot.netPayableAmount || '0.00' },
    ]);

    const itemsSheet = workbook.addWorksheet('BOQ & Measurements');
    itemsSheet.columns = [
      { header: 'Item No', key: 'itemNo', width: 14 },
      { header: 'Description', key: 'desc', width: 42 },
      { header: 'Unit', key: 'unit', width: 10 },
      { header: 'Contract Rate', key: 'rate', width: 15 },
      { header: 'Part Rate %', key: 'partRate', width: 12 },
      { header: 'Previous Qty', key: 'prevQty', width: 15 },
      { header: 'Current Qty', key: 'currQty', width: 15 },
      { header: 'Cumulative Qty', key: 'cumQty', width: 15 },
      { header: 'Current Amount', key: 'amount', width: 18 },
    ];

    for (const item of items) {
      itemsSheet.addRow({
        itemNo: item.snapshot_item_no,
        desc: item.snapshot_desc,
        unit: item.snapshot_unit,
        rate: Number(item.contract_rate),
        partRate: Number(item.part_rate_pct),
        prevQty: Number(item.previous_qty),
        currQty: Number(item.current_qty),
        cumQty: Number(item.cumulative_qty),
        amount: Number(item.current_amount),
      });
    }

    const raw = await workbook.xlsx.writeBuffer();
    const safeNo = String(bill.bill_number || billId).replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      buffer: Buffer.from(raw),
      filename: `${safeNo}_Rev${currentRevision?.revision_number ?? 0}.xlsx`,
    };
  }

  /**
   * Exports a clean PDF abstract for a bill revision
   */
  async exportBillPdf(billId: string): Promise<{ buffer: Buffer; filename: string }> {
    const details = await this.getBillDetails(billId);
    const { bill, currentRevision, items } = details;
    const snapshot = currentRevision?.calculation_snapshot || {};

    const lines = [
      `EPC BILLFLOW - GOVERNMENT EPC BILL ABSTRACT`,
      `Bill Number: ${bill.bill_number}  |  Type: ${bill.bill_type}  |  Revision: ${currentRevision?.revision_number ?? 0}`,
      `Status: ${bill.status}  |  Bill Date: ${bill.bill_date}`,
      `Billing Period: ${bill.billing_period_start} to ${bill.billing_period_end}`,
      `------------------------------------------------------------------------`,
      `Work Value (Pre-GST) : INR ${snapshot.workValuePreGst || '0.00'}`,
      `Output GST           : INR ${snapshot.outputGstAmount || '0.00'}`,
      `Gross Bill Amount    : INR ${snapshot.grossBillAmount || '0.00'}`,
      `Total Deductions     : INR ${snapshot.totalDeductions || '0.00'}`,
      `Net Certified Payable: INR ${snapshot.netPayableAmount || '0.00'}`,
      `------------------------------------------------------------------------`,
      `Certified BOQ Items (${items.length}):`,
      ...items.slice(0, 20).map(
        (i: any) =>
          `${i.snapshot_item_no} | Qty: ${i.current_qty} ${i.snapshot_unit} @ ${i.certified_rate} = INR ${i.current_amount}`
      ),
    ];

    const buffer = this.buildSimplePdf(lines);
    const safeNo = String(bill.bill_number || billId).replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      buffer,
      filename: `${safeNo}_Rev${currentRevision?.revision_number ?? 0}.pdf`,
    };
  }

  private buildSimplePdf(lines: string[]): Buffer {
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const textCommands = lines
      .map((line, idx) => `${idx === 0 ? '50 760 Td' : '0 -16 Td'} (${esc(line)}) Tj`)
      .join('\n');
    const streamContent = `BT\n/F1 10 Tf\n${textCommands}\nET\n`;

    const objs = [
      `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
      `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`,
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n`,
      `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}endstream\nendobj\n`,
      `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
    ];

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (const obj of objs) {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += obj;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objs.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, 'utf8');
  }

  private async buildBillPaymentSummary(client: any, billId: string) {
    const details = await client.query(
      `SELECT b.id, b.bill_number, b.status, br.calculation_snapshot
       FROM bills b LEFT JOIN bill_revisions br ON br.id=b.current_revision_id WHERE b.id=$1`, [billId]);
    if (!details.rows.length) throw new NotFoundException(`Bill with ID ${billId} not found`);
    const bill = details.rows[0];
    const payable = new Decimal(bill.calculation_snapshot?.netPayableAmount ?? 0);
    if (!payable.isFinite() || payable.lt(0)) throw new BadRequestException('Bill has an invalid certified payable amount');
    const result = await client.query(
      `SELECT p.id,p.amount,p.payment_mode,p.reference_no,p.payment_date,p.remarks,p.created_at,
              COALESCE(SUM(r.amount),0)::numeric(18,2) AS reversed_amount
       FROM payments p LEFT JOIN payment_reversals r ON r.payment_id=p.id
       WHERE p.bill_id=$1 GROUP BY p.id ORDER BY p.created_at,p.id`, [billId]);
    let total = new Decimal(0);
    const payments = result.rows.map((r:any) => {
      const amount=new Decimal(r.amount), reversed=new Decimal(r.reversed_amount||0), net=amount.minus(reversed);
      total=total.plus(net);
      return {id:r.id,amount:amount.toFixed(2),reversedAmount:reversed.toFixed(2),netAmount:net.toFixed(2),
        paymentMode:r.payment_mode,referenceNo:r.reference_no,paymentDate:r.payment_date,remarks:r.remarks,recordedAt:r.created_at};
    });
    return {billId,billNumber:bill.bill_number,status:bill.status,netPayableAmount:payable.toFixed(2),
      totalPaidAmount:total.toFixed(2),balanceRemaining:Decimal.max(0,payable.minus(total)).toFixed(2),payments};
  }

  async getBillPayments(billId: string) {
    return this.buildBillPaymentSummary(this.databaseService.getPool(), billId);
  }

  async recordPayment(
    billId: string,
    dto: { amount:number|string; paymentMode?:string; referenceNo?:string; paymentDate?:string; remarks?:string },
    user: { userId:string; companyId:string; role:string },
    idempotencyKey?: string
  ) {
    let amount: Decimal;
    try { amount=new Decimal(dto.amount as any); } catch { throw new BadRequestException('Payment amount must be a valid number'); }
    if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces()>2) throw new BadRequestException('Payment amount must be positive and have at most two decimal places');
    if (!idempotencyKey?.trim() || idempotencyKey.length>128) throw new BadRequestException('A valid Idempotency-Key header is required');
    const mode=(dto.paymentMode||'NEFT/RTGS').trim(), reference=(dto.referenceNo||`UTR-${idempotencyKey}`).trim();
    const date=dto.paymentDate||new Date().toISOString().slice(0,10);
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
    const isValidCalendarDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0,10) === date);
    const remarks = (dto.remarks || '').trim();
    if (!mode || !reference || !isValidCalendarDate) throw new BadRequestException('Payment mode, reference number and valid payment date are required');
    return this.databaseService.withTransaction(async client => {
      const b=await client.query(`SELECT b.*,p.company_id FROM bills b JOIN projects p ON p.id=b.project_id WHERE b.id=$1 FOR UPDATE OF b`,[billId]);
      if (!b.rows.length) throw new NotFoundException(`Bill with ID ${billId} not found`);
      const bill=b.rows[0];
      if (user.role!==UserRole.SYSTEM_ADMIN && bill.company_id!==user.companyId) throw new ForbiddenException('Cannot record payment for another company');
      // Serialize identical keys across different bill-row locks before checking the global unique index.
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,[`payment:${idempotencyKey}`]);
      const prior=await client.query(`SELECT * FROM payments WHERE idempotency_key=$1`,[idempotencyKey]);
      if (prior.rows.length) {
        const x=prior.rows[0];
        if (x.bill_id!==billId || x.recorded_by!==user.userId || !new Decimal(x.amount).equals(amount) || x.payment_mode!==mode || x.reference_no!==reference || String(x.payment_date).slice(0,10)!==date || (x.remarks || '')!==remarks) throw new BadRequestException('Idempotency key was already used for a different payment request');
        return this.buildBillPaymentSummary(client,billId);
      }
      const allowed=[BillStatus.APPROVED,BillStatus.READY_FOR_SUBMISSION,BillStatus.SUBMITTED_TO_DEPARTMENT,BillStatus.PAYMENT_PENDING,BillStatus.PARTIALLY_PAID];
      if (!allowed.includes(bill.status)) throw new BadRequestException(`Cannot record payment for bill in status '${bill.status}'`);
      const rev=await client.query(`SELECT calculation_snapshot FROM bill_revisions WHERE id=$1 AND bill_id=$2`,[bill.current_revision_id,billId]);
      if (!rev.rows.length) throw new BadRequestException('Current bill revision is unavailable');
      let payable:Decimal; try { payable=new Decimal(rev.rows[0].calculation_snapshot?.netPayableAmount); } catch { throw new BadRequestException('Bill has no valid certified payable amount'); }
      if (!payable.isFinite() || payable.lte(0)) throw new BadRequestException('Bill must have a positive certified payable amount before recording payment');
      const totals=await client.query(`SELECT COALESCE(SUM(p.amount),0) paid, COALESCE((SELECT SUM(r.amount) FROM payment_reversals r JOIN payments x ON x.id=r.payment_id WHERE x.bill_id=$1),0) reversed FROM payments p WHERE p.bill_id=$1`,[billId]);
      const paid=new Decimal(totals.rows[0].paid).minus(totals.rows[0].reversed), remaining=payable.minus(paid);
      if (amount.gt(remaining)) throw new BadRequestException(`Payment exceeds remaining balance (Remaining: ${Decimal.max(0,remaining).toFixed(2)})`);
      const ins=await client.query(`INSERT INTO payments (bill_id,company_id,amount,payment_mode,reference_no,payment_date,remarks,recorded_by,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,[billId,bill.company_id,amount.toFixed(2),mode,reference,date,remarks,user.userId,idempotencyKey]);
      const total=paid.plus(amount), status=total.gte(payable)?BillStatus.PAID:BillStatus.PARTIALLY_PAID;
      // Capture the pre-payment workflow state exactly once, before the first net payment.
      // Existing legacy ledger balances keep a NULL origin because their prior state is unknowable.
      await client.query(
        `UPDATE bills SET status=$1,
             payment_origin_status=CASE
               WHEN $2::numeric = 0
                 THEN COALESCE(payment_origin_status, status)
               ELSE payment_origin_status
             END,
             updated_at=NOW()
         WHERE id=$4`,
        [status, paid.toFixed(2), totals.rows[0].reversed, billId]
      );
      await client.query(`INSERT INTO audit_logs(table_name,record_id,action,new_values,user_id) VALUES('payments',$1,'PAYMENT_RECORDED',$2::jsonb,$3)`,[ins.rows[0].id,JSON.stringify({billId,amount:amount.toFixed(2),paymentMode:mode,referenceNo:reference,paymentDate:date,remarks,idempotencyKey}),user.userId]);
      await NotificationsService.enqueueInTransaction(client, {
        companyId: bill.company_id, projectId: bill.project_id, actorUserId: user.userId,
        eventType: 'PAYMENT_RECORDED', entityType: 'BILL', entityId: billId,
        dedupeKey: `PAYMENT_RECORDED:${ins.rows[0].id}`,
        title: `Payment recorded for bill ${bill.bill_number || billId}`,
        message: `A payment of ₹${amount.toFixed(2)} was recorded (${mode}, reference ${reference}).`,
        actionUrl: `/payments?billId=${billId}`,
      });
      return this.buildBillPaymentSummary(client,billId);
    });
  }

  async reversePayment(billId:string,paymentId:string,dto:{amount:number|string;reason:string},user:{userId:string;companyId:string;role:string},idempotencyKey?:string) {
    let amount:Decimal; try { amount=new Decimal(dto.amount as any); } catch { throw new BadRequestException('Reversal amount must be valid'); }
    const reason=(dto.reason||'').trim();
    if (!amount.isFinite()||amount.lte(0)||amount.decimalPlaces()>2||!reason) throw new BadRequestException('A positive reversal amount (maximum two decimals) and reason are required');
    if (!idempotencyKey?.trim()||idempotencyKey.length>128) throw new BadRequestException('A valid Idempotency-Key header is required');
    return this.databaseService.withTransaction(async client=>{
      const b=await client.query(`SELECT b.id,b.project_id,p.company_id FROM bills b JOIN projects p ON p.id=b.project_id WHERE b.id=$1 FOR UPDATE OF b`,[billId]);
      if (!b.rows.length) throw new NotFoundException('Bill not found');
      if (user.role!==UserRole.SYSTEM_ADMIN&&b.rows[0].company_id!==user.companyId) throw new ForbiddenException('Cannot reverse a payment for another company');
      // Use a separate namespace from payment creation while serializing retries globally.
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,[`reversal:${idempotencyKey}`]);
      const prior=await client.query(`SELECT * FROM payment_reversals WHERE idempotency_key=$1`,[idempotencyKey]);
      if (prior.rows.length) {
        const existing=prior.rows[0];
        if (existing.payment_id!==paymentId || existing.reversed_by!==user.userId || !new Decimal(existing.amount).equals(amount) || (existing.reason || '')!==reason) throw new BadRequestException('Idempotency key was already used for a different reversal');
        const paymentBill=await client.query(`SELECT bill_id FROM payments WHERE id=$1`,[paymentId]);
        if (!paymentBill.rows.length || paymentBill.rows[0].bill_id!==billId) throw new BadRequestException('Idempotency key was already used for a different reversal');
        return this.buildBillPaymentSummary(client,billId);
      }
      const payment=await client.query(`SELECT * FROM payments WHERE id=$1 AND bill_id=$2 FOR UPDATE`,[paymentId,billId]);
      if(!payment.rows.length) throw new NotFoundException('Payment not found');
      const sum=await client.query(`SELECT COALESCE(SUM(amount),0) reversed FROM payment_reversals WHERE payment_id=$1`,[paymentId]);
      const remaining=new Decimal(payment.rows[0].amount).minus(sum.rows[0].reversed);
      if(amount.gt(remaining)) throw new BadRequestException(`Reversal exceeds unreversed payment amount (${remaining.toFixed(2)} remaining)`);
      const ins=await client.query(`INSERT INTO payment_reversals(payment_id,amount,reason,reversed_by,idempotency_key) VALUES($1,$2,$3,$4,$5) RETURNING id`,[paymentId,amount.toFixed(2),reason,user.userId,idempotencyKey]);
      await client.query(`INSERT INTO audit_logs(table_name,record_id,action,new_values,user_id) VALUES('payment_reversals',$1,'PAYMENT_REVERSED',$2::jsonb,$3)`,[ins.rows[0].id,JSON.stringify({billId,paymentId,amount:amount.toFixed(2),reason,idempotencyKey}),user.userId]);
      await NotificationsService.enqueueInTransaction(client, {
        companyId: b.rows[0].company_id, projectId: b.rows[0].project_id, actorUserId: user.userId,
        eventType: 'PAYMENT_REVERSED', entityType: 'BILL', entityId: billId,
        dedupeKey: `PAYMENT_REVERSED:${ins.rows[0].id}`,
        title: `Payment reversed for bill ${billId}`,
        message: `A payment reversal of ₹${amount.toFixed(2)} was recorded. Reason: ${reason}`,
        actionUrl: `/payments?billId=${billId}`,
      });
      const summary=await this.buildBillPaymentSummary(client,billId), payable=new Decimal(summary.netPayableAmount), paid=new Decimal(summary.totalPaidAmount);
      if (paid.isZero()) {
        // Restore the original state for new ledger entries. Legacy entries have no reliable
        // pre-payment state, so PAYMENT_PENDING is the explicit safe fallback.
        await client.query(
          `UPDATE bills
           SET status=COALESCE(payment_origin_status, $1),
               payment_origin_status=NULL,
               updated_at=NOW()
           WHERE id=$2`,
          [BillStatus.PAYMENT_PENDING, billId]
        );
      } else {
        const status=paid.gte(payable)?BillStatus.PAID:BillStatus.PARTIALLY_PAID;
        await client.query(
          `UPDATE bills SET status=$1,updated_at=NOW() WHERE id=$2`,
          [status,billId]
        );
      }
      return this.buildBillPaymentSummary(client,billId);
    });
  }

}
