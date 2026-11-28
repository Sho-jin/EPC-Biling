import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service';
import { UserRole } from '@epc-billflow/shared';

@Injectable()
export class ProjectScopeGuard implements CanActivate {
  constructor(private readonly databaseService: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Unauthenticated request');
    }

    // System Admin & Company Admin have access across projects
    if (user.role === UserRole.SYSTEM_ADMIN || user.role === UserRole.COMPANY_ADMIN) {
      return true;
    }

    const projectId = request.params.projectId || request.params.id || request.body?.projectId;
    if (!projectId) {
      return true; // No project scope param to validate
    }

    const client = this.databaseService.getPool();
    const res = await client.query(
      `SELECT id, role FROM project_users WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
      [projectId, user.userId]
    );

    if (res.rows.length === 0) {
      throw new ForbiddenException('Access denied: You are not assigned to this project');
    }

    request.projectUserRole = res.rows[0].role;
    return true;
  }
}
