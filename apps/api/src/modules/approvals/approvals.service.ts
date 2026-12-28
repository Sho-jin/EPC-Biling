import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { UserRole } from '@epc-billflow/shared';
import { RevisionsService } from '../revisions/revisions.service';
import {
  BillStatus,
  ReviewCommentTargetType,
  ReviewCommentStatus,
} from '@epc-billflow/shared';

export interface CreateReviewCommentDto {
  targetType: ReviewCommentTargetType | string;
  targetId?: string;
  comment: string;
}

@Injectable()
export class ApprovalsService {
  private readonly logger = new Logger(ApprovalsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly revisionsService: RevisionsService
  ) {}

  /**
   * Retrieves HQ Approval Queue: bills in SUBMITTED or UNDER_REVIEW status
   */
  async getApprovalQueue(user: { userId: string; companyId: string; role: string }) {
    const client = this.databaseService.getPool();
    const query = `
      SELECT 
        b.id as bill_id,
        b.bill_number,
        b.bill_type,
        b.status as bill_status,
        b.created_by as creator_id,
        b.billing_period_start,
        b.billing_period_end,
        b.bill_date,
        b.created_at,
        p.name as project_name,
        p.project_code,
        c.contract_no,
        u.full_name as created_by_name,
        br.id as current_revision_id,
        br.revision_number,
        br.calculation_snapshot->>'netPayableAmount' as net_payable_amount,
        br.submitted_at
      FROM bills b
      JOIN projects p ON b.project_id = p.id
      JOIN contracts c ON b.contract_id = c.id
      JOIN users u ON b.created_by = u.id
      JOIN bill_revisions br ON b.current_revision_id = br.id
      WHERE b.status IN ('SUBMITTED', 'UNDER_REVIEW')
        AND ($1 = $2 OR p.company_id = $3)
        AND ($1 IN ($2, $4, $6) OR EXISTS (
          SELECT 1 FROM project_users pu
          WHERE pu.project_id = b.project_id AND pu.user_id = $5
        ))
      ORDER BY br.submitted_at ASC
    `;
    const res = await client.query(query, [
      user.role, UserRole.SYSTEM_ADMIN, user.companyId, UserRole.COMPANY_ADMIN, user.userId,
      UserRole.HQ_APPROVER
    ]);
    return res.rows;
  }

  async assertRevisionAccess(
    revisionId: string,
    user: { userId: string; companyId: string; role: string }
  ) {
    const client = this.databaseService.getPool();
    const result = await client.query(
      `SELECT b.id, b.project_id, p.company_id
       FROM bill_revisions br
       JOIN bills b ON b.id = br.bill_id
       JOIN projects p ON p.id = b.project_id
       WHERE br.id = $1 LIMIT 1`,
      [revisionId]
    );
    if (result.rows.length === 0) throw new NotFoundException(`Revision ${revisionId} not found`);
    const bill = result.rows[0];
    if (user.role === UserRole.SYSTEM_ADMIN) return true;
    if (bill.company_id !== user.companyId) {
      throw new ForbiddenException('Access denied: revision belongs to another company');
    }
    if (user.role === UserRole.COMPANY_ADMIN || user.role === UserRole.HQ_APPROVER) return true;
    const assignment = await client.query(
      `SELECT 1 FROM project_users WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
      [bill.project_id, user.userId]
    );
    if (assignment.rows.length === 0) {
      throw new ForbiddenException('Access denied: you are not assigned to this project');
    }
    return true;
  }

  /**
   * Attaches a granular review comment to a bill, boq item, measurement, or document
   */
  async addComment(
    revisionId: string,
    dto: CreateReviewCommentDto,
    user: { userId: string; companyId: string; role: string }
  ) {
    await this.assertRevisionAccess(revisionId, user);
    if (!dto.comment || dto.comment.trim().length === 0) {
      throw new BadRequestException('Review comment text cannot be empty');
    }

    const client = this.databaseService.getPool();
    const query = `
      INSERT INTO review_comments (
        bill_revision_id, target_type, target_id, author_id, comment, status
      ) VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `;
    const res = await client.query(query, [
      revisionId,
      dto.targetType,
      dto.targetId || null,
      user.userId,
      dto.comment,
      ReviewCommentStatus.OPEN,
    ]);
    return res.rows[0];
  }

  /**
   * Lists review comments for a bill revision
   */
  async getComments(revisionId: string, user: { userId: string; companyId: string; role: string }) {
    await this.assertRevisionAccess(revisionId, user);
    const client = this.databaseService.getPool();
    const res = await client.query(
      `SELECT rc.*, u.full_name AS author_name
       FROM review_comments rc
       LEFT JOIN users u ON rc.author_id = u.id
       WHERE rc.bill_revision_id = $1
       ORDER BY rc.created_at ASC`,
      [revisionId]
    );
    return res.rows;
  }

  /**
   * Internal HQ Approval
   * Enforces creator != approver separation of duties per Blueprint Section 1.4 & 4.3
   */
  async approveBill(revisionId: string, user: { userId: string; companyId: string; role: string }) {
    await this.assertRevisionAccess(revisionId, user);
    return this.databaseService.withTransaction(async (client) => {
      // 1. Fetch revision & parent bill
      const revRes = await client.query(
        `SELECT br.*, b.created_by, b.id as parent_bill_id, b.bill_number, b.status as bill_status
         FROM bill_revisions br
         JOIN bills b ON br.bill_id = b.id
         WHERE br.id = $1 FOR UPDATE`,
        [revisionId]
      );
      if (revRes.rows.length === 0) {
        throw new NotFoundException(`Revision ${revisionId} not found`);
      }
      const data = revRes.rows[0];

      // 2. Enforce Creator != Approver separation of duties
      if (data.created_by === user.userId) {
        throw new ForbiddenException(
          `EPC BillFlow Separation of Duties Violation: Bill creator cannot approve their own bill. (Creator: ${data.created_by}, Approver: ${user.userId})`
        );
      }

      // 3. Mark revision and bill APPROVED
      await client.query(`UPDATE bill_revisions SET status = $1 WHERE id = $2`, [
        BillStatus.APPROVED,
        revisionId,
      ]);

      const billRes = await client.query(
        `UPDATE bills SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [BillStatus.APPROVED, data.parent_bill_id]
      );

      // 4. Log audit log
      await client.query(
        `INSERT INTO audit_logs (table_name, record_id, action, new_values, user_id)
         VALUES ('bills', $1, 'BILL_APPROVED', $2, $3)`,
        [data.parent_bill_id, JSON.stringify({ revisionId, status: BillStatus.APPROVED }), user.userId]
      );

      this.logger.log(`Bill ${data.bill_number} (Rev ${data.revision_number}) approved by ${user.userId}`);
      return {
        success: true,
        bill: billRes.rows[0],
      };
    });
  }

  /**
   * Returns a bill for site corrections
   * Transitions state to RETURNED and generates editable Revision N+1
   */
  async returnBill(revisionId: string, returnNote: string, user: { userId: string; companyId: string; role: string }) {
    await this.assertRevisionAccess(revisionId, user);
    if (!returnNote || returnNote.trim().length === 0) {
      throw new BadRequestException('Mandatory correction note is required when returning a bill');
    }

    return this.databaseService.withTransaction(async (client) => {
      const revRes = await client.query(
        `SELECT br.*, b.id as parent_bill_id, b.bill_number
         FROM bill_revisions br
         JOIN bills b ON br.bill_id = b.id
         WHERE br.id = $1 FOR UPDATE`,
        [revisionId]
      );
      if (revRes.rows.length === 0) {
        throw new NotFoundException(`Revision ${revisionId} not found`);
      }
      const data = revRes.rows[0];

      // Mark current revision as RETURNED
      await client.query(
        `UPDATE bill_revisions SET status = $1, correction_note = $2 WHERE id = $3`,
        [BillStatus.RETURNED, returnNote, revisionId]
      );

      // Transition bill status to RETURNED
      await client.query(`UPDATE bills SET status = $1, updated_at = NOW() WHERE id = $2`, [
        BillStatus.RETURNED,
        data.parent_bill_id,
      ]);

      // Clone editable Revision N+1
      const cloneResult = await this.revisionsService.cloneToNextRevision(
        revisionId,
        returnNote,
        user
      );

      // Add audit log
      await client.query(
        `INSERT INTO audit_logs (table_name, record_id, action, new_values, user_id)
         VALUES ('bills', $1, 'BILL_RETURNED', $2, $3)`,
        [
          data.parent_bill_id,
          JSON.stringify({
            returnedRevision: data.revision_number,
            newRevision: cloneResult.newRevision.revision_number,
            returnNote,
          }),
          user.userId,
        ]
      );

      return {
        message: 'Bill returned for site correction. Revision N+1 created.',
        returnedRevisionId: revisionId,
        newRevision: cloneResult.newRevision,
      };
    });
  }

  /**
   * Permanently rejects a bill
   */
  async rejectBill(revisionId: string, reason: string, user: { userId: string; companyId: string; role: string }) {
    await this.assertRevisionAccess(revisionId, user);
    if (!reason || reason.trim().length === 0) {
      throw new BadRequestException('Mandatory rejection reason is required');
    }

    return this.databaseService.withTransaction(async (client) => {
      const revRes = await client.query(
        `SELECT br.*, b.id as parent_bill_id
         FROM bill_revisions br
         JOIN bills b ON br.bill_id = b.id
         WHERE br.id = $1 FOR UPDATE`,
        [revisionId]
      );
      if (revRes.rows.length === 0) {
        throw new NotFoundException(`Revision ${revisionId} not found`);
      }
      const data = revRes.rows[0];

      await client.query(`UPDATE bill_revisions SET status = $1 WHERE id = $2`, [
        BillStatus.REJECTED,
        revisionId,
      ]);
      await client.query(`UPDATE bills SET status = $1, updated_at = NOW() WHERE id = $2`, [
        BillStatus.REJECTED,
        data.parent_bill_id,
      ]);

      await client.query(
        `INSERT INTO audit_logs (table_name, record_id, action, new_values, user_id)
         VALUES ('bills', $1, 'BILL_REJECTED', $2, $3)`,
        [data.parent_bill_id, JSON.stringify({ reason }), user.userId]
      );

      return { success: true, status: BillStatus.REJECTED };
    });
  }
}
