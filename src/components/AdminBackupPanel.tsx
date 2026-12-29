import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  DatabaseBackup,
  Download,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { sendTestPushRequest, type PortalKind } from '../lib/api';
import { subscribeDeviceToWebPush } from '../lib/push';
import type { BackupLogItem, SystemSettings } from '../types';

interface AdminBackupPanelProps {
  portal: PortalKind;
  isPrimarySuperAdmin: boolean;
  settings: SystemSettings;
  backupLogs: BackupLogItem[];
  counts: {
    whitelist: number;
    users: number;
    savedVenues: number;
    lectures: number;
    attendance: number;
    payments: number;
    requests: number;
    auditLogs: number;
    trash: number;
  };
  runAction: (
    payload: Record<string, unknown>,
    successMsg: string
  ) => Promise<{ ok: boolean; [key: string]: unknown } | null>;
}

function formatAgeLabel(iso?: string | null): { text: string; stale: boolean } {
  if (!iso) return { text: 'Never backed up yet', stale: true };
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return { text: 'Unknown', stale: true };
  const diffMs = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return { text: 'Just now', stale: false };
  if (mins < 60) return { text: `${mins} min ago`, stale: false };
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return { text: `${hrs}h ago`, stale: false };
  const days = Math.floor(hrs / 24);
  return { text: `${days} day${days === 1 ? '' : 's'} ago`, stale: days >= 7 };
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminBackupPanel: React.FC<AdminBackupPanelProps> = ({
  portal,
  isPrimarySuperAdmin,
  settings,
  backupLogs,
  counts,
  runAction,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    exportedAt: string;
    counts: Record<string, number>;
    raw: Record<string, unknown>;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const age = useMemo(
    () => formatAgeLabel(settings.last_backup_at),
    [settings.last_backup_at]
  );

  const handleDownloadBackup = async () => {
    setDownloading(true);
    try {
      const res = await runAction(
        { action: 'export_backup', backup_type: 'manual_download' },
        'Full database backup downloaded & timestamp recorded!'
      );
      if (!res?.ok || !res.backup) return;
      const jsonStr = JSON.stringify(res.backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(
        d.getMinutes()
      ).padStart(2, '0')}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `MCT_Full_Backup_${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const handlePickRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (parsed.schema !== 'mct_attendance_backup_v1' || !parsed.tables) {
          alert('Invalid backup file. Please select a valid MCT_Full_Backup_*.json file.');
          return;
        }
        setPendingRestore({
          filename: file.name,
          exportedAt: parsed.exported_at || 'Unknown',
          counts: parsed.counts || {},
          raw: parsed,
        });
      } catch {
        alert('Could not read JSON backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    if (
      !window.confirm(
        `Restore records from "${pendingRestore.filename}"? Existing matching IDs will be updated cleanly.`
      )
    ) {
      return;
    }
    setRestoring(true);
    try {
      const res = await runAction(
        { action: 'restore_backup', backup: pendingRestore.raw },
        'Database backup restored successfully!'
      );
      if (res?.ok) setPendingRestore(null);
    } finally {
      setRestoring(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    try {
      const sub = await subscribeDeviceToWebPush(portal);
      if (!sub.ok) {
        setPushMsg(sub.error || 'Could not subscribe device.');
        return;
      }
      const res = await sendTestPushRequest(portal);
      setPushMsg(
        res.ok
          ? `Test notification sent to ${res.sent} device(s) — check your lock screen!`
          : res.error || 'Push dispatch failed.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const statTiles = [
    { label: 'Whitelist', value: counts.whitelist },
    { label: 'Accounts', value: counts.users },
    { label: 'Saved Venues', value: counts.savedVenues },
    { label: 'Courses', value: counts.lectures },
    { label: 'Check-Ins', value: counts.attendance },
    { label: 'Payments', value: counts.payments },
    { label: 'Requests', value: counts.requests },
    { label: 'Audit Events', value: counts.auditLogs },
    { label: 'Trash Items', value: counts.trash },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Last Backed Up Hero Card */}
      <div className="rounded-2xl mct-surface-hero p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 mct-text-primary shrink-0" />
              Database Backup &amp; Recovery
            </h2>
            <p className="text-xs text-slate-400">
              Export a complete timestamped snapshot of your MCT database — and track exactly when it was last backed up.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 self-start sm:self-center ${
              age.stale ? 'mct-badge-danger' : 'mct-badge-primary'
            }`}
          >
            {age.stale ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {age.stale ? 'Backup Recommended' : 'Up to Date'}
          </span>
        </div>

        {/* Last Backup Date Display */}
        <div className="rounded-xl mct-inset p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 mct-text-primary" />
              Last Backed Up
            </div>
            <div className="text-sm sm:text-base font-bold text-white">
              {settings.last_backup_at
                ? new Date(settings.last_backup_at).toLocaleString(undefined, {
                    weekday: 'short',
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'No backup created yet'}
            </div>
            <div className="text-[11px] text-slate-400">
              {age.text}
              {settings.last_backup_summary ? ` • ${settings.last_backup_summary}` : ''}
            </div>
          </div>

          {isPrimarySuperAdmin && (
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl mct-btn-primary text-xs font-bold shrink-0"
            >
              {downloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Preparing Backup...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download Full Backup (.JSON)
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Live Table Snapshot Grid */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
        {statTiles.map((tile) => (
          <div key={tile.label} className="rounded-xl mct-surface p-2.5 text-center min-w-0">
            <div className="text-base sm:text-lg font-bold text-white">{tile.value}</div>
            <div className="text-[10px] text-slate-400 truncate">{tile.label}</div>
          </div>
        ))}
      </div>

      {/* Restore & Push Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {isPrimarySuperAdmin && (
          <div className="rounded-2xl mct-surface p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Upload className="w-4 h-4 mct-text-primary" />
              Restore from Backup File
            </h3>
            <p className="text-xs text-slate-400">
              Upload a previously downloaded <code className="mct-text-primary">MCT_Full_Backup_*.json</code> file to recover whitelist, venues, courses, attendance, and payments safely.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handlePickRestoreFile}
              className="hidden"
            />
            {!pendingRestore ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                Choose Backup File (.JSON)
              </button>
            ) : (
              <div className="rounded-xl mct-inset p-3 space-y-2.5 text-xs">
                <div className="font-semibold text-white truncate">{pendingRestore.filename}</div>
                <div className="text-[11px] text-slate-400">
                  Exported: {new Date(pendingRestore.exportedAt).toLocaleString()}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                  {Object.entries(pendingRestore.counts).map(([k, v]) => (
                    <span key={k} className="px-2 py-0.5 rounded-full mct-badge-muted">
                      {k.replace(/_/g, ' ')}: {v}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                    className="px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-bold"
                  >
                    {restoring ? 'Restoring...' : 'Confirm Restore'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="px-3 py-2 rounded-xl mct-btn-ghost text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl mct-surface p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Bell className="w-4 h-4 mct-text-primary" />
            Lock-Screen Push Notification Test
          </h3>
          <p className="text-xs text-slate-400">
            Verify background Web Push alerts with the rounded circle-tick icon on this device (works even when the app is minimized or locked).
          </p>
          <button
            type="button"
            disabled={pushBusy}
            onClick={() => void handleTestPush()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
          >
            {pushBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            Enable &amp; Send Test Push
          </button>
          {pushMsg && <p className="text-[11px] mct-text-primary font-medium">{pushMsg}</p>}
        </div>
      </div>

      {/* Backup History Table */}
      <div className="rounded-2xl mct-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10">
          <h3 className="text-sm font-bold text-white">Backup History ({backupLogs.length})</h3>
        </div>
        {backupLogs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No backups recorded yet. Click <strong>Download Full Backup</strong> above to create your first snapshot.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/35 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-2.5">Date &amp; Time</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Summary</th>
                  <th className="px-4 py-2.5">Size</th>
                  <th className="px-4 py-2.5">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {backupLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5 text-white font-medium whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded-full mct-badge-primary text-[10px] font-semibold capitalize">
                        {log.backup_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{log.notes || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                      {formatBytes(log.size_bytes)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                      {log.created_by || 'Admin'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
