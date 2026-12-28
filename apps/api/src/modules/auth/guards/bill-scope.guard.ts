import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service';
import { UserRole } from '@epc-billflow/shared';

/**
 * Enforces tenant and project scope for routes containing a bill :id.
 * System Admin is the only cross-company role. Company Admin is restricted
 * to their own company; all other users must also have a project assignment.
 */
@Injectable()
export class BillScopeGuard implements CanActivate {
  constructor(private readonly databaseService: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const billId = request.params?.id;

    if (!user) throw new ForbiddenException('Unauthenticated request');
    if (!billId) return true;
    if (user.role === UserRole.SYSTEM_ADMIN) return true;

    const pool = this.databaseService.getPool();
    const result = await pool.query(
      `SELECT b.id, b.project_id, p.company_id
       FROM bills b
       JOIN projects p ON p.id = b.project_id
       WHERE b.id = $1`,
      [billId]
    );

    if (result.rows.length === 0) throw new NotFoundException('Bill not found');
    const bill = result.rows[0];

    if (bill.company_id !== user.companyId) {
      throw new ForbiddenException('Access denied: bill belongs to another company');
    }

    // HQ Approvers may review every bill within their own company,
    // regardless of project assignment. Cross-company access was rejected above.
    if (user.role === UserRole.COMPANY_ADMIN || user.role === UserRole.HQ_APPROVER) return true;

    const assignment = await pool.query(
      `SELECT 1 FROM project_users
       WHERE project_id = $1 AND user_id = $2
       LIMIT 1`,
      [bill.project_id, user.userId]
    );
    if (assignment.rows.length === 0) {
      throw new ForbiddenException('Access denied: you are not assigned to this project');
    }

    return true;
  }
}
