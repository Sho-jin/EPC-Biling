
import { ApprovalsService } from './approvals.service';
import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { BillStatus } from '@epc-billflow/shared';

describe('ApprovalsService — transaction-safe approval workflow', () => {
  let service: ApprovalsService;
  let db: any;
  let revisions: any;
  let client: any;

  const user = (
    userId = 'approver-1',
    role = 'COMPANY_ADMIN',
    companyId = 'company-1',
  ) => ({
    userId,
    companyId,
    role,
  });

  const setupActionable = (billOverrides: Record<string, any> = {}) => {
    client.query
      .mockResolvedValueOnce({ rows: [{ bill_id: 'bill-1' }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'bill-1',
            project_id: 'project-1',
            company_id: 'company-1',
            current_revision_id: 'rev-1',
            status: BillStatus.SUBMITTED,
            created_by: 'creator-1',
            bill_number: 'RA/001',
            ...billOverrides,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'rev-1',
            bill_id: 'bill-1',
            revision_number: 0,
            status: BillStatus.SUBMITTED,
          },
        ],
      });
  };

  beforeEach(() => {
    client = {
      query: jest.fn(),
    };

    db = {
      withTransaction: jest.fn(async (fn) => fn(client)),
      getPool: jest.fn(),
    };

    revisions = {
      cloneToNextRevision: jest.fn(),
      cloneToNextRevisionInTransaction: jest.fn(),
    };

    service = new ApprovalsService(db, revisions);
  });

  // -------------------------------------------------------
  // APPROVAL
  // -------------------------------------------------------

  it('approves a current submitted revision when approver differs from creator', async () => {
    setupActionable();

    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'bill-1', status: BillStatus.APPROVED }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.approveBill('rev-1', user());

    expect(result.success).toBe(true);
    expect(result.bill.status).toBe(BillStatus.APPROVED);
    expect(db.withTransaction).toHaveBeenCalledTimes(1);
    expect(client.query).toHaveBeenCalledTimes(6);
  });

  it('prevents a creator from approving their own bill', async () => {
    setupActionable({ created_by: 'approver-1' });

    await expect(
      service.approveBill('rev-1', user()),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(client.query).toHaveBeenCalledTimes(3);
  });

  it('rejects a stale revision', async () => {
    setupActionable({ current_revision_id: 'rev-new' });

    await expect(
      service.approveBill('rev-1', user()),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(client.query).toHaveBeenCalledTimes(3);
  });

  it('rejects an already processed bill', async () => {
    setupActionable({ status: BillStatus.APPROVED });

    await expect(
      service.approveBill('rev-1', user()),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  // -------------------------------------------------------
  // COMPANY AND PROJECT AUTHORIZATION
  // -------------------------------------------------------

  it('denies approval when the bill belongs to another company', async () => {
    setupActionable({ company_id: 'company-2' });

    await expect(
      service.approveBill('rev-1', user()),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Locator, bill lock, and revision lock.
    expect(client.query).toHaveBeenCalledTimes(3);
  });

  it('denies a user without project assignment', async () => {
    setupActionable();

    // Project assignment lookup returns no rows.
    client.query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.approveBill(
        'rev-1',
        user('site-user', 'SITE_ENGINEER'),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows HQ_APPROVER without project assignment within their own company', async () => {
    setupActionable();

    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'bill-1', status: BillStatus.APPROVED }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.approveBill(
      'rev-1',
      user('hq-user', 'HQ_APPROVER'),
    );

    expect(result.success).toBe(true);
    expect(result.bill.status).toBe(BillStatus.APPROVED);
    expect(client.query).toHaveBeenCalledTimes(6);
  });

  it('allows SYSTEM_ADMIN to approve across company boundaries', async () => {
    setupActionable({ company_id: 'company-2' });

    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'bill-1', status: BillStatus.APPROVED }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.approveBill(
      'rev-1',
      user('system-admin', 'SYSTEM_ADMIN', 'system-company'),
    );

    expect(result.success).toBe(true);
    expect(result.bill.status).toBe(BillStatus.APPROVED);
    expect(client.query).toHaveBeenCalledTimes(6);
  });

  // -------------------------------------------------------
  // RETURN AND REVISION CLONING
  // -------------------------------------------------------

  it('requires a correction note before opening a transaction', async () => {
    await expect(
      service.returnBill('rev-1', '  ', user()),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(db.withTransaction).not.toHaveBeenCalled();
  });

  it('returns and clones using the same transaction client', async () => {
    setupActionable();

    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    revisions.cloneToNextRevisionInTransaction.mockResolvedValue({
      newRevision: {
        id: 'rev-2',
        revision_number: 1,
        status: BillStatus.DRAFT,
      },
      clonedItemsCount: 2,
      clonedMeasurementsCount: 3,
    });

    const result = await service.returnBill(
      'rev-1',
      'Correct quantities',
      user(),
    );

    expect(result.newRevision.id).toBe('rev-2');

    expect(
      revisions.cloneToNextRevisionInTransaction,
    ).toHaveBeenCalledWith(
      client,
      'rev-1',
      'Correct quantities',
      user(),
    );

    expect(
      revisions.cloneToNextRevision,
    ).not.toHaveBeenCalled();
  });

  it('propagates revision cloning failures during return', async () => {
    setupActionable();

    // Return revision and bill update queries.
    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    revisions.cloneToNextRevisionInTransaction.mockRejectedValue(
      new Error('Revision cloning failed'),
    );

    await expect(
      service.returnBill(
        'rev-1',
        'Correct quantities',
        user(),
      ),
    ).rejects.toThrow('Revision cloning failed');

    expect(
      revisions.cloneToNextRevisionInTransaction,
    ).toHaveBeenCalledWith(
      client,
      'rev-1',
      'Correct quantities',
      user(),
    );

    // Three authorization/locking queries + two return updates.
    expect(client.query).toHaveBeenCalledTimes(5);
  });

  // -------------------------------------------------------
  // REJECTION
  // -------------------------------------------------------

  it('rejects with a reason and records the rejection', async () => {
    setupActionable();

    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.rejectBill(
      'rev-1',
      'Material discrepancy',
      user(),
    );

    expect(result.status).toBe(BillStatus.REJECTED);
    expect(client.query).toHaveBeenCalledTimes(6);
  });

  it('requires a rejection reason', async () => {
    await expect(
      service.rejectBill('rev-1', '', user()),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(db.withTransaction).not.toHaveBeenCalled();
  });
});
