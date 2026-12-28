import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { BillScopeGuard } from './bill-scope.guard';
import { UserRole } from '@epc-billflow/shared';

describe('BillScopeGuard tenant isolation', () => {
  const makeGuard = (rows: any[][]) => {
    const query = jest.fn();
    rows.forEach((result) => query.mockResolvedValueOnce({ rows: result }));
    const database = { getPool: () => ({ query }) } as any;
    return { guard: new BillScopeGuard(database), query };
  };

  const context = (user: any, params: any = { id: 'bill-1' }) => ({
    switchToHttp: () => ({ getRequest: () => ({ user, params }) }),
  }) as any;

  it('allows System Admin cross-company access', async () => {
    const { guard, query } = makeGuard([]);
    await expect(guard.canActivate(context({
      userId: 'sys-1', companyId: 'company-a', role: UserRole.SYSTEM_ADMIN,
    }))).resolves.toBe(true);
    expect(query).not.toHaveBeenCalled();
  });

  it('blocks a bill belonging to another company', async () => {
    const { guard } = makeGuard([[{ id: 'bill-1', project_id: 'project-1', company_id: 'company-b' }]]);
    await expect(guard.canActivate(context({
      userId: 'staff-a', companyId: 'company-a', role: UserRole.SITE_ENGINEER,
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks an unassigned employee from a same-company bill', async () => {
    const { guard } = makeGuard([
      [{ id: 'bill-1', project_id: 'project-1', company_id: 'company-a' }],
      [],
    ]);
    await expect(guard.canActivate(context({
      userId: 'staff-a', companyId: 'company-a', role: UserRole.SITE_ENGINEER,
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows a Company Admin to access a bill in their company', async () => {
    const { guard } = makeGuard([[{ id: 'bill-1', project_id: 'project-1', company_id: 'company-a' }]]);
    await expect(guard.canActivate(context({
      userId: 'admin-a', companyId: 'company-a', role: UserRole.COMPANY_ADMIN,
    }))).resolves.toBe(true);
  });

  it('allows an HQ Approver to access an unassigned bill in their own company', async () => {
    const { guard, query } = makeGuard([
      [{ id: 'bill-1', project_id: 'project-1', company_id: 'company-a' }],
    ]);
    await expect(guard.canActivate(context({
      userId: 'hq-approver-a', companyId: 'company-a', role: UserRole.HQ_APPROVER,
    }))).resolves.toBe(true);
    // HQ approval access is company-wide, so no project assignment query is needed.
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('returns not found for an unknown bill', async () => {
    const { guard } = makeGuard([[]]);
    await expect(guard.canActivate(context({
      userId: 'admin-a', companyId: 'company-a', role: UserRole.COMPANY_ADMIN,
    }))).rejects.toBeInstanceOf(NotFoundException);
  });
});
