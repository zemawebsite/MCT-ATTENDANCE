import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { SystemSoundType } from '../lib/sound';
import type { SecurityEvent } from '../types';

interface AdminAuditLogPanelProps {
  events: SecurityEvent[];
  runAction: (
    payload: Record<string, unknown>,
    successMsg: string,
    sound?: SystemSoundType
  ) => Promise<Record<string, unknown> | null>;
}

const PAGE_SIZE = 50;

type AuditFilter = 'all' | 'violations' | 'devices' | 'lockdown';

const INFO_EVENT_TYPES = new Set([
  'device_authenticated',
  'portal_unlocked',
  'portal_auto_unlocked',
  'lockout_cleared',
]);

export const AdminAuditLogPanel: React.FC<AdminAuditLogPanelProps> = ({
  events,
  runAction,
}) => {
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (filter === 'violations') {
        if (
          ![
            'second_account_attempt',
            'device_mismatch',
            'duplicate_receipt_attempt',
          ].includes(ev.event_type)
        ) {
          return false;
        }
      } else if (filter === 'devices') {
        if (
          !['device_authenticated', 'device_unbound', 'lockout_cleared'].includes(
            ev.event_type
          )
        ) {
          return false;
        }
      } else if (filter === 'lockdown') {
        if (
          ![
            'portal_locked',
            'portal_lockdown_updated',
            'portal_unlocked',
            'portal_auto_unlocked',
          ].includes(ev.event_type)
        ) {
          return false;
        }
      }

      if (!q) return true;
      return (
        ev.details.toLowerCase().includes(q) ||
        ev.event_type.toLowerCase().includes(q) ||
        (ev.owner_name || '').toLowerCase().includes(q) ||
        (ev.attempted_email || '').toLowerCase().includes(q)
      );
    });
  }, [events, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [filter, search]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const allOnPageSelected =
    pageItems.length > 0 && pageItems.every((ev) => selectedIds.includes(ev.id));

  const toggleSelectPage = () => {
    if (allOnPageSelected) {
      const pageSet = new Set(pageItems.map((e) => e.id));
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      const next = new Set(selectedIds);
      for (const e of pageItems) next.add(e.id);
      setSelectedIds(Array.from(next));
    }
  };

  const handleDeleteIds = async (ids: string[]) => {
    if (ids.length === 0) return;
    const prompt =
      ids.length === 1
        ? 'Move this audit log entry to Trash? You can restore it later from the Trash tab.'
        : `Move ${ids.length} selected audit log entries to Trash? You can restore them later from the Trash tab.`;
    if (!window.confirm(prompt)) return;

    setBusy(true);
    try {
      const res = await runAction(
        { action: 'delete_audit_log', event_ids: ids },
        ids.length === 1
          ? 'Audit log entry moved to Trash.'
          : `${ids.length} audit log entries moved to Trash.`,
        'alert'
      );
      if (res?.ok) {
        const removed = new Set(ids);
        setSelectedIds((prev) => prev.filter((id) => !removed.has(id)));
      }
    } finally {
      setBusy(false);
    }
  };

  const startNum = filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endNum = Math.min(page * PAGE_SIZE, filtered.length);

  return (
    <div className="rounded-2xl mct-surface p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 mct-text-primary" />
            Security &amp; Activity Audit Log ({filtered.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Showing 50 entries per page. Deleted entries move safely to the Trash tab where they
            can be restored or permanently erased.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {pageItems.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectPage}
              className="px-3 py-1.5 rounded-xl mct-btn-ghost text-xs font-semibold"
            >
              {allOnPageSelected ? 'Unselect Page' : `Select Page (${pageItems.length})`}
            </button>
          )}
          {selectedIds.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeleteIds(selectedIds)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl mct-btn-danger text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected ({selectedIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Filter Pills + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5 md:flex-wrap">
          {(
            [
              { id: 'all', label: `All (${events.length})` },
              { id: 'violations', label: 'Violations' },
              { id: 'devices', label: 'Devices' },
              { id: 'lockdown', label: 'Lockdown' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                filter === f.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit log details..."
            className="w-full pl-10 pr-3 py-2 rounded-xl mct-input text-xs"
          />
        </div>
      </div>

      {/* Top Pagination Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 border-y border-white/10 py-2">
        <span>
          Showing <strong className="text-white">{startNum}–{endNum}</strong> of{' '}
          <strong className="text-white">{filtered.length}</strong> entries • Page{' '}
          <strong className="mct-text-primary">{page}</strong> of {totalPages}
        </span>
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Entries List (50 per page) */}
      {pageItems.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          No audit log entries match this filter.
        </div>
      ) : (
        <div className="space-y-2">
          {pageItems.map((ev) => {
            const isInfo = INFO_EVENT_TYPES.has(ev.event_type);
            const checked = selectedIds.includes(ev.id);
            return (
              <div
                key={ev.id}
                className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 transition ${
                  checked ? 'mct-bg-primary-soft mct-border-primary' : 'mct-inset'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds((prev) => [...prev, ev.id]);
                      } else {
                        setSelectedIds((prev) => prev.filter((id) => id !== ev.id));
                      }
                    }}
                    style={{ accentColor: 'var(--mct-primary)' }}
                    className="mt-1 w-3.5 h-3.5 shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`font-mono uppercase text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isInfo ? 'mct-badge-primary' : 'mct-badge-danger'
                        }`}
                      >
                        {ev.event_type.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-200 mt-1 break-words">{ev.details}</p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteIds([ev.id])}
                  title="Move Audit Log Entry to Trash"
                  className="p-1.5 rounded-lg mct-btn-danger shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Pagination Bar */}
      {totalPages > 1 && (
        <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-slate-400">
            Page {page} of {totalPages} ({filtered.length} total)
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(1)}
              className="px-2.5 py-1.5 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              First
            </button>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="px-3 py-1.5 rounded-lg mct-badge-primary font-mono font-bold text-[11px]">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(totalPages)}
              className="px-2.5 py-1.5 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              Last
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
