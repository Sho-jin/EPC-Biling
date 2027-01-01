import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { PoolClient } from 'pg';

export interface WorkflowNotificationEvent {
  companyId: string;
  projectId: string;
  actorUserId: string;
  eventType: string;
  entityType: 'BILL' | 'DOCUMENT';
  entityId: string;
  dedupeKey: string;
  title: string;
  message: string;
  actionUrl: string;
  includeCreator?: boolean;
  creatorUserId?: string;
}

export interface NotificationListQuery {
  limit?: number | string;
  offset?: number | string;
  unreadOnly?: boolean | string;
}

export interface NotificationUser {
  userId: string;
  companyId: string;
}

@Injectable()
export class NotificationsService {
  /** Writes the outbox event and per-user inbox rows using the caller's transaction. */
  static async enqueueInTransaction(client: PoolClient, event: WorkflowNotificationEvent): Promise<void> {
    if (!event.companyId || !event.projectId || !event.actorUserId) return;

    const recipients = await client.query(
      `SELECT DISTINCT u.id
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.company_id = $1 AND u.is_active = TRUE AND u.id <> $2
         AND (
           r.name IN ('HQ_APPROVER', 'COMPANY_ADMIN')
           OR EXISTS (
             SELECT 1 FROM project_users pu
             WHERE pu.project_id = $3 AND pu.user_id = u.id
           )
           OR ($4::boolean = TRUE AND u.id = $5)
         )`,
      [event.companyId, event.actorUserId, event.projectId, Boolean(event.includeCreator), event.creatorUserId || null],
    );
    const recipientUserIds: string[] = (recipients?.rows || []).map((row: any) => row.id).filter(Boolean);
    if (recipientUserIds.length === 0) return;

    const outbox = await client.query(
      `INSERT INTO notification_outbox
         (company_id, project_id, actor_user_id, event_type, entity_type, entity_id, payload, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`,
      [event.companyId, event.projectId, event.actorUserId, event.eventType, event.entityType, event.entityId,
        JSON.stringify({ recipientUserIds }), event.dedupeKey],
    );
    const outboxId = outbox?.rows?.[0]?.id;
    if (!outboxId) return;

    await client.query(
      `INSERT INTO notifications
         (outbox_event_id, user_id, company_id, project_id, event_type, title, message, entity_type, entity_id, action_url)
       SELECT $1, recipient_id, $2, $3, $4, $5, $6, $7, $8, $9
       FROM unnest($10::uuid[]) AS recipient_id
       ON CONFLICT (outbox_event_id, user_id) DO NOTHING`,
      [outboxId, event.companyId, event.projectId, event.eventType, event.title, event.message,
        event.entityType, event.entityId, event.actionUrl, recipientUserIds],
    );
    await client.query(
      `UPDATE notification_outbox SET status = 'PROCESSED', processed_at = NOW(), locked_at = NULL
       WHERE id = $1 AND status = 'PENDING'`,
      [outboxId],
    );
  }

  constructor(private readonly databaseService: DatabaseService) {}

  private normalizePage(value: number | string | undefined, fallback: number, max: number): number {
    const parsed = value === undefined ? fallback : Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) return fallback;
    return Math.min(parsed, max);
  }

  async list(user: NotificationUser, query: NotificationListQuery = {}) {
    const limit = this.normalizePage(query.limit, 20, 100);
    const offset = this.normalizePage(query.offset, 0, 100_000);
    const unreadOnly = query.unreadOnly === true || query.unreadOnly === 'true';
    const result = await this.databaseService.getPool().query(
      `SELECT id, event_type, title, message, entity_type, entity_id,
              project_id, action_url, read_at, created_at
       FROM notifications
       WHERE user_id = $1 AND company_id = $2
         AND ($3::boolean = FALSE OR read_at IS NULL)
       ORDER BY created_at DESC, id DESC
       LIMIT $4 OFFSET $5`,
      [user.userId, user.companyId, unreadOnly, limit, offset],
    );
    return { items: result.rows, limit, offset };
  }

  async unreadCount(user: NotificationUser): Promise<{ count: number }> {
    const result = await this.databaseService.getPool().query(
      `SELECT COUNT(*)::integer AS count
       FROM notifications
       WHERE user_id = $1 AND company_id = $2 AND read_at IS NULL`,
      [user.userId, user.companyId],
    );
    return { count: Number(result.rows[0]?.count ?? 0) };
  }

  async markRead(notificationId: string, user: NotificationUser) {
    const result = await this.databaseService.getPool().query(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, NOW())
       WHERE id = $1 AND user_id = $2 AND company_id = $3
       RETURNING id, read_at`,
      [notificationId, user.userId, user.companyId],
    );
    if (result.rows.length === 0) throw new NotFoundException('Notification not found');
    return { success: true, notification: result.rows[0] };
  }

  async markAllRead(user: NotificationUser): Promise<{ updated: number }> {
    const result = await this.databaseService.getPool().query(
      `UPDATE notifications
       SET read_at = NOW()
       WHERE user_id = $1 AND company_id = $2 AND read_at IS NULL
       RETURNING id`,
      [user.userId, user.companyId],
    );
    return { updated: result.rowCount ?? result.rows.length };
  }
}
