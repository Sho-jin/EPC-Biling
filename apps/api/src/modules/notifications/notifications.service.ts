import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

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
