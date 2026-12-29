import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { SystemSoundType } from '../lib/sound';
import type { TrashEntityType, TrashItem } from '../types';

interface AdminTrashPanelProps {
  items: TrashItem[];
  runAction: (
    payload: Record<string, unknown>,
    successMsg: string,
    sound?: SystemSoundType
  ) => Promise<Record<string, unknown> | null>;
}

const PAGE_SIZE = 50;

const TYPE_LABELS: Record<TrashEntityType, string> = {
  account: 'Account',
  lecture: 'Lecture',
  attendance: 'Attendance',
  payment_item: 'Payment / Textbook',
  audit_log: 'Audit Log',
};

export const AdminTrashPanel: React.FC<AdminTrashPanelProps> = ({
  items,
  runAction,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | TrashEntityType>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      all: items.length,
      account: 0,
      lecture: 0,
      attendance: 0,
      payment_item: 0,
      audit_log: 0,
    };
    for (const it of items) {
      map[it.entity_type] = (map[it.entity_type] || 0) + 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (typeFilter !== 'all' && it.entity_type !== typeFilter) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        (it.subtitle || '').toLowerCase().includes(q) ||
        (it.deleted_by || '').toLowerCase().includes(q)
      );
    });
  }, [items, typeFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    setPage(1);
  }, [typeFilter, search]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const handleRestore = async (item: TrashItem) => {
    setBusyId(item.id);
    try {
      await runAction(
        { action: 'restore_trash', trash_id: item.id },
        `Restored "${item.title}" back to live records.`,
        'success'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async (item: TrashItem) => {
    if (
      !window.confirm(
        `Permanently delete "${item.title}"? This action CANNOT be undone and the item will be erased forever.`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    try {
      await runAction(
        { action: 'permanent_delete_trash', trash_id: item.id },
        `Permanently deleted "${item.title}".`,
        'alert'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    const label =
      typeFilter === 'all'
        ? `ALL ${items.length} item(s) in Trash`
        : `all ${counts[typeFilter]} ${TYPE_LABELS[typeFilter]} item(s) in Trash`;
    if (
      !window.confirm(
        `Permanently erase ${label}? This CANNOT be undone.`
      )
    ) {
      return;
    }
    setBusyId('__empty__');
    try {
      await runAction(
        { action: 'empty_trash', entity_type: typeFilter },
        `Permanently emptied ${label}.`,
        'alert'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl mct-surface p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-400" />
            Trash Bin ({items.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Every deleted account, lecture, attendance record, textbook/payment item, or audit log
            entry is held here. Restore anytime or permanently delete.
          </p>
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            disabled={busyId === '__empty__'}
            onClick={() => void handleEmptyTrash()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-danger-solid text-xs font-bold shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {typeFilter === 'all'
              ? `Empty Trash (${items.length})`
              : `Empty ${TYPE_LABELS[typeFilter]} (${counts[typeFilter]})`}
          </button>
        )}
      </div>

      {/* Category Filter Pills + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5 lg:flex-wrap">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'account', label: `Accounts (${counts.account})` },
              { id: 'lecture', label: `Lectures (${counts.lecture})` },
              { id: 'attendance', label: `Attendance (${counts.attendance})` },
              { id: 'payment_item', label: `Payments (${counts.payment_item})` },
              { id: 'audit_log', label: `Audit Logs (${counts.audit_log})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                typeFilter === f.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative lg:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deleted items..."
            className="w-full pl-10 pr-3 py-2 rounded-xl mct-input text-xs"
          />
        </div>
      </div>

      {/* Trash Items List */}
      {pageItems.length === 0 ? (
        <div className="py-12 text-center space-y-1">
          <p className="text-xs font-semibold text-slate-300">Trash is empty</p>
          <p className="text-[11px] text-slate-500">
            Deleted items will appear here so you can restore them or permanently erase them.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {pageItems.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className="p-3.5 rounded-xl mct-inset flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase mct-badge-primary">
                      {TYPE_LABELS[item.entity_type] || item.entity_type}
                    </span>
                    <span className="font-bold text-white text-sm truncate">
                      {item.title}
                    </span>
                  </div>
                  {item.subtitle && (
                    <p className="text-[11px] text-slate-300 break-words">{item.subtitle}</p>
                  )}
                  <div className="text-[10px] text-slate-500">
                    Deleted by <strong className="text-slate-400">{item.deleted_by || 'Staff'}</strong>{' '}
                    • {new Date(item.deleted_at).toLocaleString()}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto sm:shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRestore(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg mct-btn-primary text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePermanentDelete(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg mct-btn-danger text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Forever
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400">
            Showing {(page - 1) * PAGE_SIZE + 1}–
            {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg mct-btn-ghost disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="px-2.5 py-1 rounded-lg mct-badge-muted font-mono text-[11px]">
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
          </div>
        </div>
      )}
    </div>
  );
};
