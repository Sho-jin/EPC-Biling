import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ProjectScopeGuard } from './project-scope.guard';
import { UserRole } from '@epc-billflow/shared';

describe('ProjectScopeGuard tenant isolation', () => {
  const makeGuard = (rows: any[][]) => {
    const query = jest.fn();
    rows.forEach((result) => query.mockResolvedValueOnce({ rows: result }));
    const database = { getPool: () => ({ query }) } as any;
    return { guard: new ProjectScopeGuard(database), query };
  };

  const context = (user: any, params: any = { id: 'project-1' }, body: any = {}) => ({
    switchToHttp: () => ({ getRequest: () => ({ user, params, body }) }),
  }) as any;

  it('allows a System Admin across companies', async () => {
    const { guard } = makeGuard([[{ id: 'project-1', company_id: 'company-b' }]]);
    await expect(guard.canActivate(context({
      userId: 'sys-1', companyId: 'company-a', role: UserRole.SYSTEM_ADMIN,
    }))).resolves.toBe(true);
  });

  it('blocks a Company Admin from another company', async () => {
    const { guard } = makeGuard([[{ id: 'project-1', company_id: 'company-b' }]]);
    await expect(guard.canActivate(context({
      userId: 'admin-a', companyId: 'company-a', role: UserRole.COMPANY_ADMIN,
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks an unassigned employee in their own company', async () => {
    const { guard } = makeGuard([
      [{ id: 'project-1', company_id: 'company-a' }],
      [],
    ]);
    await expect(guard.canActivate(context({
      userId: 'staff-1', companyId: 'company-a', role: UserRole.SITE_ENGINEER,
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an assigned employee in their own company', async () => {
    const { guard } = makeGuard([
      [{ id: 'project-1', company_id: 'company-a' }],
      [{ role: 'SITE_ENGINEER' }],
    ]);
    await expect(guard.canActivate(context({
      userId: 'staff-1', companyId: 'company-a', role: UserRole.SITE_ENGINEER,
    }))).resolves.toBe(true);
  });

  it('returns not found for a missing project', async () => {
    const { guard } = makeGuard([[]]);
    await expect(guard.canActivate(context({
      userId: 'admin-a', companyId: 'company-a', role: UserRole.COMPANY_ADMIN,
    }))).rejects.toBeInstanceOf(NotFoundException);
  });
});
