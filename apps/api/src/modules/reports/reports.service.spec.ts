import { ReportsService } from './reports.service';
import { UserRole } from '@epc-billflow/shared';

describe('ReportsService dashboard tenant scope', () => {
  it('includes HQ approvers in company-wide dashboard access', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const service = new ReportsService({ getPool: () => ({ query }) } as any);

    await service.getDashboardMetrics({ userId: 'hq-1', companyId: 'company-1', role: UserRole.HQ_APPROVER });

    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('($1 IN ($2, $4, $5) OR EXISTS'),
      [UserRole.HQ_APPROVER, UserRole.SYSTEM_ADMIN, 'company-1', UserRole.COMPANY_ADMIN, UserRole.HQ_APPROVER, 'hq-1'],
    );
  });
});
