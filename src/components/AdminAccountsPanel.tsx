import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Smartphone,
  Trash2,
  Unlock,
  UserCheck,
} from 'lucide-react';
import { isUserLockedOut } from '../lib/api';
import type { UserProfile } from '../types';

interface AdminAccountsPanelProps {
  currentUserId: string;
  users: UserProfile[];
  onUnbindDevice: (target: UserProfile) => void;
  onDeleteAccount: (target: UserProfile) => void;
}

const PAGE_SIZE = 25;

export const AdminAccountsPanel: React.FC<AdminAccountsPanelProps> = ({
  currentUserId,
  users,
  onUnbindDevice,
  onDeleteAccount,
}) => {
  const [roleTab, setRoleTab] = useState<'student' | 'cr' | 'all'>('student');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const studentAccounts = useMemo(
    () => users.filter((u) => u.role === 'student'),
    [users]
  );
  const crAccounts = useMemo(
    () => users.filter((u) => u.role === 'cr'),
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleTab === 'student' && u.role !== 'student') return false;
      if (roleTab === 'cr' && u.role !== 'cr') return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        (u.reg_no || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.device_label || '').toLowerCase().includes(q)
      );
    });
  }, [users, roleTab, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    setPage(1);
  }, [roleTab, search]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const boundStudents = useMemo(
    () => studentAccounts.filter((u) => Boolean(u.device_fingerprint)).length,
    [studentAccounts]
  );

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl mct-surface p-4">
          <div className="text-xs text-slate-400">Student Accounts</div>
          <div className="text-2xl font-bold mct-text-primary mt-1">
            {studentAccounts.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Registered on MCT AS</div>
        </div>
        <div className="rounded-2xl mct-surface p-4">
          <div className="text-xs text-slate-400">Bound Student Phones</div>
          <div className="text-2xl font-bold text-white mt-1">{boundStudents}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {Math.max(0, studentAccounts.length - boundStudents)} unbound
          </div>
        </div>
        <div className="rounded-2xl mct-surface p-4">
          <div className="text-xs text-slate-400">Course Rep Accounts</div>
          <div className="text-2xl font-bold text-white mt-1">{crAccounts.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Authorized MCT CR</div>
        </div>
        <div className="rounded-2xl mct-surface p-4">
          <div className="text-xs text-slate-400">Total Portal Accounts</div>
          <div className="text-2xl font-bold text-white mt-1">{users.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Deleted accounts go to Trash</div>
        </div>
      </div>

      {/* Sub-Tabs & Search */}
      <div className="rounded-2xl mct-surface p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'student', label: `Student Accounts (${studentAccounts.length})` },
                { id: 'cr', label: `Course Reps (${crAccounts.length})` },
                { id: 'all', label: `All Accounts (${users.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRoleTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  roleTab === t.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, Reg No, email, device..."
              className="w-full pl-10 pr-3 py-2 rounded-xl mct-input text-xs"
            />
          </div>
        </div>

        {/* Account Cards */}
        {pageItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No accounts match your filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pageItems.map((u) => {
              const lock = isUserLockedOut(u);
              const isSelf = u.id === currentUserId;
              const isAdminAccount = u.role === 'super_admin';
              const displayName = isAdminAccount ? 'Super Admin (MCT AD)' : u.full_name;

              return (
                <div
                  key={u.id}
                  className="p-3.5 rounded-xl mct-inset flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-sm truncate">
                        {displayName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase mct-badge-primary">
                        {u.role === 'super_admin'
                          ? 'ADMIN'
                          : u.role === 'cr'
                          ? 'COURSE REP'
                          : 'STUDENT'}
                      </span>
                      {lock.locked && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold mct-badge-danger">
                          Locked ({lock.remainingText} left)
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-300 font-mono truncate">
                      {u.reg_no ? `${u.reg_no} • ` : ''}
                      {u.email}
                      {u.phone ? ` • ${u.phone}` : ''}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Smartphone className="w-3.5 h-3.5 mct-text-primary shrink-0" />
                      <span className="truncate">
                        {isAdminAccount
                          ? 'Multi-Device Enabled (Admin Only)'
                          : u.device_fingerprint
                          ? `Bound to ${u.device_label || 'Phone'} (DEV-${u.device_fingerprint
                              .slice(0, 8)
                              .toUpperCase()})`
                          : 'Unbound (locks automatically on next sign-in)'}
                      </span>
                    </div>
                  </div>

                  {!isSelf && !isAdminAccount && (
                    <div className="flex items-center gap-2 shrink-0">
                      {u.device_fingerprint && (
                        <button
                          type="button"
                          onClick={() => onUnbindDevice(u)}
                          title="Reset Bound Phone"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg mct-btn-tinted text-xs font-semibold"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Reset Phone
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !window.confirm(
                              `Move "${u.full_name}" (${u.reg_no || u.email}) to Trash? You can restore this account later from the Trash tab.`
                            )
                          ) {
                            return;
                          }
                          onDeleteAccount(u);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg mct-btn-danger text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  )}

                  {isSelf && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg mct-badge-muted text-[10px] font-semibold shrink-0">
                      <UserCheck className="w-3 h-3" />
                      Current Session
                    </span>
                  )}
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
    </div>
  );
};
