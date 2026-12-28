import { Injectable, CanActivate, ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service';
import { UserRole } from '@epc-billflow/shared';

@Injectable()
export class ProjectScopeGuard implements CanActivate {
  constructor(private readonly databaseService: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) throw new ForbiddenException('Unauthenticated request');

    const projectId = request.params.projectId || request.params.id || request.body?.projectId;
    if (!projectId) return true;

    const client = this.databaseService.getPool();
    const projectRes = await client.query(
      `SELECT id, company_id FROM projects WHERE id = $1 LIMIT 1`,
      [projectId]
    );
    if (projectRes.rows.length === 0) throw new NotFoundException('Project not found');

    const project = projectRes.rows[0];
    if (user.role === UserRole.SYSTEM_ADMIN) return true;

    if (project.company_id !== user.companyId) {
      throw new ForbiddenException('Access denied: project belongs to another company');
    }

    if (user.role === UserRole.COMPANY_ADMIN) return true;

    const assignment = await client.query(
      `SELECT role FROM project_users
       WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
      [projectId, user.userId]
    );
    if (assignment.rows.length === 0) {
      throw new ForbiddenException('Access denied: you are not assigned to this project');
    }

    request.projectUserRole = assignment.rows[0].role;
    return true;
  }
}
