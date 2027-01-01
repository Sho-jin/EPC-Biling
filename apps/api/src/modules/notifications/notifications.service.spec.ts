import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  const query = jest.fn();
  const service = new NotificationsService({ getPool: () => ({ query }) } as any);
  const user = { userId: 'user-1', companyId: 'company-1' };

  beforeEach(() => query.mockReset());

  it('lists only the authenticated user notifications with bounded pagination', async () => {
    query.mockResolvedValue({ rows: [{ id: 'n1' }] });
    const result = await service.list(user, { limit: '500', offset: '4' });
    expect(result).toEqual({ items: [{ id: 'n1' }], limit: 100, offset: 4 });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('user_id = $1 AND company_id = $2'),
      ['user-1', 'company-1', false, 100, 4]);
  });

  it('filters unread notifications when requested', async () => {
    query.mockResolvedValue({ rows: [] });
    await service.list(user, { unreadOnly: 'true' });
    expect(query.mock.calls[0][1][2]).toBe(true);
  });

  it('returns the unread count as a number', async () => {
    query.mockResolvedValue({ rows: [{ count: '7' }] });
    await expect(service.unreadCount(user)).resolves.toEqual({ count: 7 });
    expect(query.mock.calls[0][0]).toContain('user_id = $1 AND company_id = $2 AND read_at IS NULL');
  });

  it('marks only the authenticated user notification as read', async () => {
    query.mockResolvedValue({ rows: [{ id: 'n1', read_at: new Date() }] });
    const result = await service.markRead('n1', user);
    expect(result.success).toBe(true);
    expect(query.mock.calls[0][1]).toEqual(['n1', 'user-1', 'company-1']);
  });

  it('does not disclose notifications belonging to another user or company', async () => {
    query.mockResolvedValue({ rows: [] });
    await expect(service.markRead('foreign-id', user)).rejects.toBeInstanceOf(NotFoundException);
    expect(query.mock.calls[0][1]).toEqual(['foreign-id', 'user-1', 'company-1']);
  });

  it('marks all unread notifications for the authenticated user only', async () => {
    query.mockResolvedValue({ rows: [{ id: 'n1' }, { id: 'n2' }], rowCount: 2 });
    await expect(service.markAllRead(user)).resolves.toEqual({ updated: 2 });
    expect(query.mock.calls[0][0]).toContain('user_id = $1 AND company_id = $2 AND read_at IS NULL');
    expect(query.mock.calls[0][1]).toEqual(['user-1', 'company-1']);
  });
});
