import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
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
  async getApprovalQueue() {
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
      ORDER BY br.submitted_at ASC
    `;
    const res = await client.query(query);
    return res.rows;
  }

  /**
   * Attaches a granular review comment to a bill, boq item, measurement, or document
   */
  async addComment(
    revisionId: string,
    dto: CreateReviewCommentDto,
    user: { userId: string }
  ) {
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
  async getComments(revisionId: string) {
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
  async approveBill(revisionId: string, user: { userId: string }) {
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
  async returnBill(revisionId: string, returnNote: string, user: { userId: string }) {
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
  async rejectBill(revisionId: string, reason: string, user: { userId: string }) {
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
