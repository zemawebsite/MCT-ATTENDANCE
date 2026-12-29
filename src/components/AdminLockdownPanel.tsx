import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Lock,
  Radio,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import type { SystemSoundType } from '../lib/sound';
import type { SecurityEvent, SystemSettings } from '../types';

interface AdminLockdownPanelProps {
  settings: SystemSettings;
  activeLectureCount: number;
  securityEvents: SecurityEvent[];
  runAction: (
    payload: Record<string, unknown>,
    successMsg: string,
    sound?: SystemSoundType
  ) => Promise<Record<string, unknown> | null>;
}

type TimerMode = 'manual' | '15m' | '30m' | '1h' | '2h' | 'custom';

function toLocalDateTimeInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const AdminLockdownPanel: React.FC<AdminLockdownPanelProps> = ({
  settings,
  activeLectureCount,
  securityEvents,
  runAction,
}) => {
  const isLocked = Boolean(settings.student_portal_locked);

  // Reason field MUST start completely empty when portal is unlocked — Admin types it themselves
  const [reason, setReason] = useState<string>(() =>
    settings.student_portal_locked ? settings.student_lockdown_message || '' : ''
  );
  const [timerMode, setTimerMode] = useState<TimerMode>(() =>
    settings.student_portal_locked && settings.student_lockdown_until ? 'custom' : 'manual'
  );
  const [customUnlockAt, setCustomUnlockAt] = useState<string>(() =>
    toLocalDateTimeInputValue(settings.student_lockdown_until)
  );
  const [closeActiveLectures, setCloseActiveLectures] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);

  // Keep local editor synced cleanly when lock state transitions externally (e.g. auto-unlock)
  useEffect(() => {
    if (!isLocked) {
      setReason('');
      setTimerMode('manual');
      setCustomUnlockAt('');
    } else if (settings.student_lockdown_message && !reason) {
      setReason(settings.student_lockdown_message);
    }
  }, [isLocked]);

  const computeUnlockIso = (): string | null => {
    if (timerMode === 'manual') return null;
    const now = Date.now();
    if (timerMode === '15m') return new Date(now + 15 * 60000).toISOString();
    if (timerMode === '30m') return new Date(now + 30 * 60000).toISOString();
    if (timerMode === '1h') return new Date(now + 60 * 60000).toISOString();
    if (timerMode === '2h') return new Date(now + 120 * 60000).toISOString();
    if (timerMode === 'custom' && customUnlockAt) {
      const parsed = new Date(customUnlockAt);
      if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now) {
        return parsed.toISOString();
      }
    }
    return null;
  };

  const handleLockOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const unlockIso = computeUnlockIso();
      await runAction(
        {
          action: 'set_portal_lockdown',
          locked: true,
          message: trimmed,
          unlock_at: unlockIso,
          close_active_lectures: !isLocked && closeActiveLectures,
        },
        isLocked
          ? 'Updated live Student Portal lockdown message.'
          : 'Student Portal (MCT AS) is now LOCKED DOWN.',
        'alert'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async () => {
    setBusy(true);
    try {
      const res = await runAction(
        {
          action: 'set_portal_lockdown',
          locked: false,
          message: '',
          unlock_at: null,
        },
        'Student Portal (MCT AS) unlocked and back online!',
        'toggle_on'
      );
      if (res?.ok) {
        setReason('');
        setTimerMode('manual');
        setCustomUnlockAt('');
      }
    } finally {
      setBusy(false);
    }
  };

  const lockdownLogs = securityEvents
    .filter((ev) =>
      [
        'portal_locked',
        'portal_lockdown_updated',
        'portal_unlocked',
        'portal_auto_unlocked',
      ].includes(ev.event_type)
    )
    .slice(0, 6);

  return (
    <div
      className={`rounded-2xl border p-5 space-y-5 transition-colors ${
        isLocked
          ? 'bg-rose-950/25 border-rose-500/40'
          : 'bg-slate-900 border-slate-800'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              {isLocked ? (
                <Lock className="w-4 h-4 text-rose-400" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-400" />
              )}
              Student Portal Lockdown & Shutdown Control
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                isLocked
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 animate-pulse'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              }`}
            >
              <Radio className="w-3 h-3" />
              {isLocked ? 'MCT AS LOCKED DOWN' : 'MCT AS ONLINE'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Instantly shut down the Student Portal (MCT AS) for updates or maintenance and display
            your custom notice to every student. Course Rep (MCT CR) and Admin (MCT AD) remain
            accessible.
          </p>
        </div>

        {isLocked && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUnlock()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shrink-0 shadow-lg shadow-emerald-950/50 transition cursor-pointer"
          >
            <Unlock className="w-4 h-4" />
            {busy ? 'Unlocking...' : 'Unlock & Reopen MCT AS'}
          </button>
        )}
      </div>

      {/* Active Lockdown Summary Strip */}
      {isLocked && (
        <div className="rounded-xl bg-slate-950/80 border border-rose-500/30 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-rose-300 font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Lockdown Active — All student logins, sign-ups, check-ins, and uploads are blocked server-side.
            </div>
            <div className="text-[11px] text-slate-400">
              {settings.student_lockdown_started_at && (
                <span>
                  Started: {new Date(settings.student_lockdown_started_at).toLocaleString()}
                </span>
              )}
              {settings.student_lockdown_until && (
                <span className="text-amber-300 ml-2">
                  • Scheduled auto-unlock:{' '}
                  {new Date(settings.student_lockdown_until).toLocaleString()}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Editor + Live Student Preview Grid */}
      <form onSubmit={handleLockOrUpdate} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Empty Reason Textarea & Scheduling Controls */}
        <div className="lg:col-span-7 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-200">
                Shutdown Reason Message for Students <span className="text-rose-400">*</span>
              </label>
              <span className="text-[10px] font-mono text-slate-500">{reason.length}/1000</span>
            </div>
            <textarea
              required
              rows={4}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Type your shutdown or update message here..."
              className="w-full px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-600 leading-relaxed"
            />
          </div>

          {/* Optional Auto-Unlock Timer */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Auto-Unlock Schedule (Optional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'manual', label: 'Manual Unlock' },
                  { id: '15m', label: '15 min' },
                  { id: '30m', label: '30 min' },
                  { id: '1h', label: '1 hour' },
                  { id: '2h', label: '2 hours' },
                  { id: 'custom', label: 'Custom Time' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTimerMode(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                    timerMode === opt.id
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {timerMode === 'custom' && (
              <input
                type="datetime-local"
                value={customUnlockAt}
                onChange={(e) => setCustomUnlockAt(e.target.value)}
                className="mt-1.5 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
            )}
          </div>

          {!isLocked && (
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={closeActiveLectures}
                onChange={(e) => setCloseActiveLectures(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 accent-amber-500"
              />
              <span>
                Automatically close any open lecture windows ({activeLectureCount} currently active)
              </span>
            </label>
          )}

          <div className="flex items-center gap-2.5 flex-wrap pt-1">
            <button
              type="submit"
              disabled={busy || !reason.trim()}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                isLocked
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : 'bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-950/50'
              }`}
            >
              {isLocked ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  {busy ? 'Updating...' : 'Update Live Lockdown Message'}
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  {busy ? 'Locking Down...' : 'Lock Down Student Portal'}
                </>
              )}
            </button>

            {!isLocked && !reason.trim() && (
              <span className="text-[11px] text-slate-500">
                Enter your shutdown message above to enable lockdown.
              </span>
            )}
          </div>
        </div>

        {/* Right: Live Preview of What Students Will See */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-slate-950 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Live Student Screen Preview</span>
            <span className="text-rose-400">MCT AS</span>
          </div>

          <div className="flex-1 rounded-xl bg-[#030712] border border-rose-500/20 p-4 flex flex-col items-center justify-center text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-bold uppercase">
              <Lock className="w-3 h-3" />
              MCT AS Portal Temporarily Locked
            </div>
            <div className="w-full rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-left">
              <div className="text-[9px] font-mono uppercase text-slate-500 mb-1">
                Official Notice
              </div>
              {reason.trim() ? (
                <p className="text-xs text-white leading-relaxed whitespace-pre-wrap break-words">
                  {reason}
                </p>
              ) : (
                <p className="text-xs text-slate-600 italic">
                  Your typed message will appear here exactly as students will see it...
                </p>
              )}
            </div>
            {timerMode !== 'manual' && (
              <div className="text-[10px] text-amber-300 font-mono">
                Includes live auto-reopen countdown timer
              </div>
            )}
          </div>

          {lockdownLogs.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-[10px] font-mono uppercase text-slate-500">
                Recent Lockdown Audit Trail
              </div>
              {lockdownLogs.slice(0, 3).map((ev) => (
                <div
                  key={ev.id}
                  className="text-[11px] text-slate-400 flex items-start justify-between gap-2"
                >
                  <span className="truncate">{ev.details}</span>
                  <span className="text-[10px] text-slate-600 shrink-0">
                    {new Date(ev.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
