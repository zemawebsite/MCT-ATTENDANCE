import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarPlus,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Loader2,
  ShieldAlert,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  deleteNotificationRequest,
  markNotificationsReadRequest,
  type PortalKind,
} from '../lib/api';
import { subscribeDeviceToWebPush } from '../lib/push';
import type { AppNotification, NotificationCategory } from '../types';

interface NotificationsPanelProps {
  portal: PortalKind;
  isStaff?: boolean;
  notifications: AppNotification[];
  unreadCount: number;
  onRefresh: () => Promise<void>;
}

type FilterKey = 'all' | 'unread' | NotificationCategory;

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'course':
      return CalendarPlus;
    case 'lecture':
      return BookOpen;
    case 'payment':
      return CreditCard;
    case 'attendance':
      return ClipboardList;
    case 'account':
      return UserCheck;
    case 'request':
      return Smartphone;
    case 'security':
      return ShieldAlert;
    default:
      return Bell;
  }
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  portal,
  isStaff = false,
  notifications,
  unreadCount,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const pushGranted =
    typeof Notification !== 'undefined' && Notification.permission === 'granted';

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'all') return true;
      if (filter === 'unread') return !n.is_read;
      return n.category === filter;
    });
  }, [notifications, filter]);

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      await markNotificationsReadRequest(portal, { notification_id: id });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setBusyId('all');
    try {
      await markNotificationsReadRequest(portal, { mark_all: true });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteNotificationRequest(portal, id);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushStatus(null);
    try {
      const res = await subscribeDeviceToWebPush(portal);
      setPushStatus(
        res.ok
          ? 'Lock-screen push notifications active on this device!'
          : res.error || 'Could not enable push notifications.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const filterChips: Array<{ id: FilterKey; label: string }> = isStaff
    ? [
        { id: 'all', label: `All (${notifications.length})` },
        { id: 'unread', label: `Unread (${unreadCount})` },
        { id: 'attendance', label: 'Check-Ins' },
        { id: 'payment', label: 'Payments' },
        { id: 'course', label: 'Courses' },
        { id: 'account', label: 'Accounts' },
        { id: 'request', label: 'Requests' },
        { id: 'system', label: 'System' },
      ]
    : [
        { id: 'all', label: `All (${notifications.length})` },
        { id: 'unread', label: `Unread (${unreadCount})` },
        { id: 'course', label: 'Courses' },
        { id: 'lecture', label: 'Lectures' },
        { id: 'payment', label: 'Payments' },
        { id: 'request', label: 'Requests' },
        { id: 'system', label: 'System' },
      ];

  return (
    <div className="space-y-4">
      {/* Header Summary Bar */}
      <div className="rounded-2xl mct-surface-hero p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 mct-text-primary shrink-0" />
              Notifications
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full mct-badge-solid text-[10.5px] font-extrabold">
                  {unreadCount} unread
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              All saved alerts appear here and push automatically to your lock screen even when the app is closed.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {!pushGranted && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleEnablePush()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
              >
                {pushBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
                Enable Lock-Screen Push
              </button>
            )}
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyId === 'all'}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
              >
                {busyId === 'all' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="w-3.5 h-3.5" />
                )}
                Mark All Read
              </button>
            )}
          </div>
        </div>

        {pushStatus && <p className="text-[11px] mct-text-primary font-medium">{pushStatus}</p>}
      </div>

      {/* Swipeable Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5">
        {filterChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setFilter(chip.id)}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              filter === chip.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Saved Notifications Feed */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl mct-surface py-12 px-4 text-center space-y-2">
          <div className="w-10 h-10 rounded-2xl mct-badge-primary mx-auto flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-white">
            {filter === 'unread' ? 'All caught up!' : 'No notifications here yet'}
          </h3>
          <p className="text-xs text-slate-400">
            {filter === 'unread'
              ? 'You have read all saved notifications.'
              : 'New courses, lectures, payments, and alerts will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((n) => {
            const Icon = getCategoryIcon(n.category);
            return (
              <div
                key={n.id}
                className={`rounded-2xl p-3.5 sm:p-4 flex items-start gap-3 transition ${
                  n.is_read ? 'mct-surface opacity-85' : 'mct-surface-hero'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    n.is_read ? 'mct-badge-muted' : 'mct-badge-primary'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      {!n.is_read && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--mct-primary)' }}
                        />
                      )}
                      <h3 className="text-xs sm:text-sm font-bold text-white break-words">
                        {n.title}
                      </h3>
                    </div>
                    <span className="text-[10.5px] text-slate-400 whitespace-nowrap shrink-0">
                      {formatRelativeTime(n.created_at)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed break-words">{n.body}</p>

                  <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full mct-badge-muted font-semibold">
                      {n.category}
                    </span>

                    {!n.is_read && (
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => void handleMarkRead(n.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold mct-text-primary hover:underline cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Mark read
                      </button>
                    )}

                    {isStaff && (
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => void handleDelete(n.id)}
                        title="Delete notification"
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-400 ml-auto cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
