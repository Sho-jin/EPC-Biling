import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { UserRole } from '@epc-billflow/shared';

export interface CreateProjectDto {
  companyId: string;
  projectCode: string;
  name: string;
  clientDepartment: string;
  workOrderNo?: string;
  location?: string;
  contractValue?: number;
  startDate?: string;
  endDate?: string;
}

export interface CreateContractDto {
  contractNo: string;
  title: string;
  contractValue: number;
  agreementDate?: string;
  retentionCapPct?: number;
  retentionCapAmount?: number;
  outputGstPct?: number;
}

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async createProject(dto: CreateProjectDto) {
    const client = this.databaseService.getPool();
    const query = `
      INSERT INTO projects (
        company_id, project_code, name, client_department, work_order_no,
        location, contract_value, start_date, end_date
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `;
    const res = await client.query(query, [
      dto.companyId,
      dto.projectCode,
      dto.name,
      dto.clientDepartment,
      dto.workOrderNo || null,
      dto.location || null,
      dto.contractValue || 0,
      dto.startDate || null,
      dto.endDate || null,
    ]);
    return res.rows[0];
  }

  async getProjectById(projectId: string) {
    const client = this.databaseService.getPool();
    const res = await client.query(`SELECT * FROM projects WHERE id = $1`, [projectId]);
    if (res.rows.length === 0) {
      throw new NotFoundException(`Project with ID ${projectId} not found`);
    }
    return res.rows[0];
  }

  async listProjects(user: { userId: string; role: string; companyId: string }) {
    const client = this.databaseService.getPool();
    if (user.role === UserRole.SYSTEM_ADMIN) {
      const res = await client.query(`SELECT * FROM projects ORDER BY created_at DESC`);
      return res.rows;
    }

    if (user.role === UserRole.COMPANY_ADMIN) {
      const res = await client.query(
        `SELECT * FROM projects WHERE company_id = $1 ORDER BY created_at DESC`,
        [user.companyId]
      );
      return res.rows;
    }

    const query = `
      SELECT p.*
      FROM projects p
      JOIN project_users pu ON p.id = pu.project_id
      WHERE pu.user_id = $1 AND p.company_id = $2
      ORDER BY p.created_at DESC
    `;
    const res = await client.query(query, [user.userId, user.companyId]);
    return res.rows;
  }

  async assignUserToProject(projectId: string, userId: string, role: string) {
    const client = this.databaseService.getPool();
    const query = `
      INSERT INTO project_users (project_id, user_id, role)
      SELECT p.id, u.id, $3
      FROM projects p
      JOIN users u ON u.id = $2 AND u.company_id = p.company_id AND u.is_active = TRUE
      WHERE p.id = $1
      ON CONFLICT (project_id, user_id)
      DO UPDATE SET role = EXCLUDED.role
      RETURNING *
    `;
    const res = await client.query(query, [projectId, userId, role]);
    if (res.rows.length === 0) {
      throw new NotFoundException('Project or active same-company user not found');
    }
    return res.rows[0];
  }

  async createContract(projectId: string, dto: CreateContractDto) {
    await this.getProjectById(projectId);
    const client = this.databaseService.getPool();
    const query = `
      INSERT INTO contracts (
        project_id, contract_no, title, contract_value, agreement_date,
        retention_cap_pct, retention_cap_amount, output_gst_pct
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;
    const res = await client.query(query, [
      projectId,
      dto.contractNo,
      dto.title,
      dto.contractValue,
      dto.agreementDate || null,
      dto.retentionCapPct ?? 5.0,
      dto.retentionCapAmount || null,
      dto.outputGstPct ?? 12.0,
    ]);
    return res.rows[0];
  }

  async getContracts(projectId: string) {
    const client = this.databaseService.getPool();
    const res = await client.query(
      `SELECT * FROM contracts WHERE project_id = $1 ORDER BY created_at ASC`,
      [projectId]
    );
    return res.rows;
  }
}
