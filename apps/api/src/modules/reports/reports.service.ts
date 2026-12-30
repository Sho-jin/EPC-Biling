import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import Decimal from 'decimal.js';
import { UserRole } from '@epc-billflow/shared';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async getDashboardMetrics(user: { userId: string; companyId: string; role: string }) {
    const pool = this.databaseService.getPool();

    const billsRes = await pool.query(`
      SELECT
        b.id,
        b.bill_number,
        b.bill_type,
        b.status,
        b.bill_date,
        b.created_at,
        p.name AS project_name,
        p.project_code,
        c.contract_no,
        u.full_name AS created_by_name,
        br.revision_number,
        br.submitted_at,
        br.calculation_snapshot->>'netPayableAmount' AS net_payable_amount,
        br.calculation_snapshot->>'grossBillAmount' AS gross_bill_amount
      FROM bills b
      LEFT JOIN projects p ON b.project_id = p.id
      LEFT JOIN contracts c ON b.contract_id = c.id
      LEFT JOIN users u ON b.created_by = u.id
      LEFT JOIN bill_revisions br ON b.current_revision_id = br.id
      WHERE ($1 = $2 OR p.company_id = $3)
        AND ($1 IN ($2, $4, $5) OR EXISTS (
          SELECT 1 FROM project_users pu
          WHERE pu.project_id = b.project_id AND pu.user_id = $6
        ))
      ORDER BY b.updated_at DESC
    `, [user.role, UserRole.SYSTEM_ADMIN, user.companyId, UserRole.COMPANY_ADMIN, UserRole.HQ_APPROVER, user.userId]);

    const paymentsRes = await pool.query(`
      SELECT paid.bill_id,
             paid.amount - COALESCE(reversed.amount, 0) AS net_paid
      FROM (
        SELECT bill_id, SUM(amount) AS amount
        FROM payments
        WHERE bill_id = ANY($1::uuid[])
        GROUP BY bill_id
      ) paid
      LEFT JOIN (
        SELECT p.bill_id, SUM(r.amount) AS amount
        FROM payments p
        JOIN payment_reversals r ON r.payment_id = p.id
        WHERE p.bill_id = ANY($1::uuid[])
        GROUP BY p.bill_id
      ) reversed ON reversed.bill_id = paid.bill_id
    `, [billsRes.rows.map((row) => row.id)]);

    const paidByBill = new Map<string, Decimal>();
    let totalPaid = new Decimal(0);
    for (const row of paymentsRes.rows) {
      const amt = new Decimal(row.net_paid || 0);
      totalPaid = totalPaid.plus(amt);
      paidByBill.set(row.bill_id, amt);
    }

    const now = Date.now();
    let pendingApprovals = 0;
    let overdueBills = 0;
    let approvedBills = 0;
    let returnedBills = 0;
    let totalCertifiedPayable = new Decimal(0);
    const ageingBuckets = { '0-7': 0, '8-15': 0, '16-30': 0, '30+': 0 };

    const recentBills = billsRes.rows.map((row) => {
      const status = row.status as string;
      const netPayable = new Decimal(row.net_payable_amount || 0);
      const paid = paidByBill.get(row.id) || new Decimal(0);
      const refTime = row.submitted_at ? new Date(row.submitted_at).getTime() : new Date(row.created_at).getTime();
      const ageingDays = Math.max(0, Math.floor((now - refTime) / (1000 * 60 * 60 * 24)));

      if (status === 'SUBMITTED' || status === 'UNDER_REVIEW' || status === 'RESUBMITTED') {
        pendingApprovals++;
        if (ageingDays > 15) overdueBills++;
        if (ageingDays <= 7) ageingBuckets['0-7']++;
        else if (ageingDays <= 15) ageingBuckets['8-15']++;
        else if (ageingDays <= 30) ageingBuckets['16-30']++;
        else ageingBuckets['30+']++;
      }

      if (status === 'RETURNED') {
        returnedBills++;
      }

      if (
        ['APPROVED', 'READY_FOR_SUBMISSION', 'SUBMITTED_TO_DEPARTMENT', 'PAYMENT_PENDING', 'PARTIALLY_PAID', 'PAID'].includes(
          status
        )
      ) {
        approvedBills++;
        totalCertifiedPayable = totalCertifiedPayable.plus(netPayable);
      }

      return {
        billId: row.id,
        billNumber: row.bill_number,
        billType: row.bill_type,
        status,
        projectName: row.project_name || 'Project',
        projectCode: row.project_code || '',
        contractNo: row.contract_no || '',
        createdByName: row.created_by_name || '',
        revisionNumber: row.revision_number ?? 0,
        netPayableAmount: Number(netPayable.toFixed(2)),
        paidAmount: Number(paid.toFixed(2)),
        ageingDays,
        billDate: row.bill_date,
      };
    });

    const outstandingReceivable = Decimal.max(0, totalCertifiedPayable.minus(totalPaid));

    return {
      totalBills: billsRes.rows.length,
      pendingApprovals,
      overdueBills,
      approvedBills,
      returnedBills,
      totalCertifiedPayable: totalCertifiedPayable.toFixed(2),
      totalPaid: totalPaid.toFixed(2),
      outstandingReceivable: outstandingReceivable.toFixed(2),
      ageingBuckets,
      recentBills: recentBills.slice(0, 10),
    };
  }
}
