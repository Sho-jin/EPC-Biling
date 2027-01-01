import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Loader2, AlertCircle, FileText, CreditCard, RotateCcw, CheckCircle2, X } from 'lucide-react';
import { api, NotificationItem } from '../../lib/api-client';

interface NotificationCenterProps {
  onOpenBill: (billId: string) => void;
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function eventIcon(eventType: string) {
  if (eventType.includes('PAYMENT')) return <CreditCard className="h-4 w-4" />;
  if (eventType.includes('RETURN')) return <RotateCcw className="h-4 w-4" />;
  if (eventType.includes('APPROVED')) return <CheckCircle2 className="h-4 w-4" />;
  return <FileText className="h-4 w-4" />;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({ onOpenBill }) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const result = await api.getNotificationUnreadCount();
      setUnreadCount(Math.max(0, Number(result.count) || 0));
    } catch {
      // Keep the last known count; the inbox will show an error if opened.
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [result, count] = await Promise.all([
        api.getNotifications(20, 0, false),
        api.getNotificationUnreadCount(),
      ]);
      setItems(Array.isArray(result.items) ? result.items : []);
      setUnreadCount(Math.max(0, Number(count.count) || 0));
    } catch (err: any) {
      setError(err?.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const timer = window.setInterval(() => void refreshCount(), 60000);
    return () => window.clearInterval(timer);
  }, [refreshCount]);

  useEffect(() => {
    if (open) void loadNotifications();
  }, [open, loadNotifications]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const markRead = async (item: NotificationItem) => {
    if (item.read_at) return;
    try {
      await api.markNotificationRead(item.id);
      const now = new Date().toISOString();
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, read_at: now } : row));
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch (err: any) {
      setError(err?.message || 'Unable to mark notification as read.');
    }
  };

  const markAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      const now = new Date().toISOString();
      setItems((current) => current.map((row) => ({ ...row, read_at: row.read_at || now })));
      setUnreadCount(0);
    } catch (err: any) {
      setError(err?.message || 'Unable to mark notifications as read.');
    }
  };

  const handleOpenItem = async (item: NotificationItem) => {
    await markRead(item);
    if (item.entity_type?.toLowerCase() === 'bill' && item.entity_id) {
      setOpen(false);
      onOpenBill(item.entity_id);
    } else if (item.action_url && item.action_url.startsWith('/')) {
      setOpen(false);
      // Only in-app relative URLs are accepted; do not navigate to an untrusted external origin.
      window.history.pushState({}, '', item.action_url);
    }
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 flex max-h-[min(80vh,620px)] w-[min(92vw,420px)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold">Notifications</h2>
              <p className="text-xs text-slate-500">{unreadCount} unread</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={markAllRead} disabled={unreadCount === 0} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40">
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
              <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {error && <div role="alert" className="flex items-start gap-2 border-b border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-700"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{error}</div>}

          <div className="overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading notifications…</div>
            ) : items.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-500">You're all caught up. No notifications yet.</div>
            ) : items.map((item) => (
              <button key={item.id} type="button" onClick={() => void handleOpenItem(item)} className={`flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${item.read_at ? 'bg-white' : 'bg-blue-50/70'}`}>
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${item.read_at ? 'bg-slate-100 text-slate-500' : 'bg-blue-100 text-blue-700'}`}>{eventIcon(item.event_type || '')}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    {!item.read_at && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" />}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-slate-600">{item.message}</span>
                  <span className="mt-1 block text-[10px] text-slate-400">{formatWhen(item.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
