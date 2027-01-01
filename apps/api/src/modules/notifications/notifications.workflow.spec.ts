import { NotificationsService } from './notifications.service';

describe('NotificationsService transactional workflow writer', () => {
  const event = {
    companyId: 'company-1', projectId: 'project-1', actorUserId: 'actor-1',
    eventType: 'BILL_APPROVED', entityType: 'BILL' as const, entityId: 'bill-1',
    dedupeKey: 'BILL_APPROVED:bill-1:revision-1', title: 'Bill approved',
    message: 'Revision 1 approved', actionUrl: '/bills/bill-1',
    includeCreator: true, creatorUserId: 'creator-1',
  };

  it('writes recipient snapshot, outbox, inbox rows and processed state on the supplied transaction client', async () => {
    const client: any = { query: jest.fn() };
    client.query
      .mockResolvedValueOnce({ rows: [{ id: 'creator-1' }, { id: 'hq-1' }, { id: 'site-1' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'outbox-1' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await NotificationsService.enqueueInTransaction(client, event);

    expect(client.query).toHaveBeenCalledTimes(4);
    expect(client.query.mock.calls[0][1]).toEqual(['company-1', 'actor-1', 'project-1', true, 'creator-1']);
    expect(client.query.mock.calls[1][0]).toContain('INSERT INTO notification_outbox');
    expect(client.query.mock.calls[1][1][6]).toEqual(JSON.stringify({ recipientUserIds: ['creator-1', 'hq-1', 'site-1'] }));
    expect(client.query.mock.calls[2][0]).toContain('INSERT INTO notifications');
    expect(client.query.mock.calls[3][0]).toContain("status = 'PROCESSED'");
  });

  it('does not create an outbox event when there are no eligible recipients', async () => {
    const client: any = { query: jest.fn().mockResolvedValueOnce({ rows: [] }) };
    await NotificationsService.enqueueInTransaction(client, event);
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it('does not duplicate inbox rows when the dedupe key already exists', async () => {
    const client: any = { query: jest.fn() };
    client.query
      .mockResolvedValueOnce({ rows: [{ id: 'hq-1' }] })
      .mockResolvedValueOnce({ rows: [] });
    await NotificationsService.enqueueInTransaction(client, event);
    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.query.mock.calls.some((call: any[]) => String(call[0]).includes('INSERT INTO notifications'))).toBe(false);
  });
});
