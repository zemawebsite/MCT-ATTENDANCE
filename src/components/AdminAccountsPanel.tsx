import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { isUserLockedOut } from '../lib/api';
import { getPresenceStatus } from '../lib/presence';
import type { SystemSoundType } from '../lib/sound';
import type { AdminTabKey, UserProfile } from '../types';

export const ADMIN_TAB_DEFS: ReadonlyArray<{
  key: AdminTabKey;
  label: string;
  desc: string;
}> = [
  { key: 'schedule', label: 'Schedule & Live ON/OFF', desc: 'Create lectures, open/close attendance & PIN' },
  { key: 'attendance', label: 'Attendance & Export', desc: 'View records, overrides, CSV & PDF exports' },
  { key: 'payments', label: 'Payments & Textbooks', desc: 'Publish items, verify receipts, delete items' },
  { key: 'whitelist', label: 'Whitelist', desc: 'Manage 170+ official MCT student records' },
  { key: 'requests', label: 'Requests & Devices', desc: 'Approve profile updates & reset bound phones' },
  { key: 'accounts', label: 'Accounts', desc: 'View, reset phone, or delete portal accounts' },
  { key: 'audit', label: 'Audit Log', desc: 'Browse & delete security audit logs' },
  { key: 'admin', label: 'System Control', desc: 'Portal lockdown & geofence settings' },
  { key: 'trash', label: 'Trash', desc: 'Restore or permanently erase deleted items' },
];

const DEFAULT_SUB_ADMIN_TABS: AdminTabKey[] = [
  'schedule',
  'attendance',
  'payments',
  'whitelist',
  'requests',
  'audit',
];

const ALL_TAB_KEYS: AdminTabKey[] = ADMIN_TAB_DEFS.map((t) => t.key);

interface AdminAccountsPanelProps {
  currentUserId: string;
  isPrimarySuperAdmin: boolean;
  isCourseRep?: boolean;
  users: UserProfile[];
  nowTick?: number;
  onUnbindDevice: (target: UserProfile) => void;
  onDeleteAccount: (target: UserProfile) => void;
  runAction: (
    payload: Record<string, unknown>,
    successMsg: string,
    sound?: SystemSoundType
  ) => Promise<Record<string, unknown> | null>;
}

const PAGE_SIZE = 25;

export const AdminAccountsPanel: React.FC<AdminAccountsPanelProps> = ({
  currentUserId,
  isPrimarySuperAdmin,
  isCourseRep = false,
  users,
  nowTick,
  onUnbindDevice,
  onDeleteAccount,
  runAction,
}) => {
  const [roleTab, setRoleTab] = useState<'student' | 'cr' | 'sub_admin' | 'all'>('student');
  const [onlyOnline, setOnlyOnline] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Create Staff Account Modal (+ button)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoleType, setNewRoleType] = useState<'cr' | 'sub_admin'>('cr');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newAllowedTabs, setNewAllowedTabs] = useState<AdminTabKey[]>(DEFAULT_SUB_ADMIN_TABS);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);

  // Edit Sub-Admin Tab Permissions Modal
  const [editingSubAdmin, setEditingSubAdmin] = useState<UserProfile | null>(null);
  const [editTabs, setEditTabs] = useState<AdminTabKey[]>([]);
  const [editBusy, setEditBusy] = useState(false);

  const studentAccounts = useMemo(() => users.filter((u) => u.role === 'student'), [users]);
  const crAccounts = useMemo(() => users.filter((u) => u.role === 'cr'), [users]);
  const subAdminAccounts = useMemo(
    () => users.filter((u) => u.role === 'super_admin' && u.is_sub_admin),
    [users]
  );

  const effectiveNow = nowTick ?? Date.now();

  const onlineStudentsCount = useMemo(
    () =>
      studentAccounts.filter((u) => getPresenceStatus(u.last_seen_at, effectiveNow).isOnline)
        .length,
    [studentAccounts, effectiveNow]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (isCourseRep && u.role !== 'student') return false;
      if (roleTab === 'student' && u.role !== 'student') return false;
      if (roleTab === 'cr' && u.role !== 'cr') return false;
      if (roleTab === 'sub_admin' && !(u.role === 'super_admin' && u.is_sub_admin)) return false;
      if (onlyOnline && !getPresenceStatus(u.last_seen_at, effectiveNow).isOnline) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        (u.reg_no || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.device_label || '').toLowerCase().includes(q)
      );
    });
  }, [users, roleTab, search, isCourseRep, onlyOnline, effectiveNow]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    setPage(1);
  }, [roleTab, search, onlyOnline]);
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

  const openCreateModal = () => {
    setCreateError(null);
    setNewRoleType('cr');
    setNewFullName('');
    setNewEmail('');
    setNewPhone('');
    setNewPassword('');
    setShowNewPassword(false);
    setNewAllowedTabs([...DEFAULT_SUB_ADMIN_TABS]);
    setShowCreateModal(true);
  };

  const toggleTabChoice = (
    list: AdminTabKey[],
    setter: React.Dispatch<React.SetStateAction<AdminTabKey[]>>,
    key: AdminTabKey
  ) => {
    setter(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!newFullName.trim() || !newEmail.trim()) {
      setCreateError('Full name and email address are required.');
      return;
    }
    if (newPassword.length < 6) {
      setCreateError('Password must be at least 6 characters.');
      return;
    }
    if (newRoleType === 'sub_admin' && newAllowedTabs.length === 0) {
      setCreateError('Enable at least one tab for this Sub-Admin.');
      return;
    }

    setCreateBusy(true);
    try {
      const res = await runAction(
        {
          action: 'create_staff_account',
          account_type: newRoleType,
          full_name: newFullName.trim(),
          email: newEmail.trim().toLowerCase(),
          phone: newPhone.trim() || null,
          password: newPassword,
          allowed_tabs: newRoleType === 'sub_admin' ? newAllowedTabs : undefined,
        },
        newRoleType === 'sub_admin'
          ? `Sub-Admin account created for ${newFullName.trim()} (${newAllowedTabs.length} tabs enabled).`
          : `Course Rep account created for ${newFullName.trim()}.`,
        'success'
      );
      if (!res?.ok) {
        setCreateError(String(res?.error || 'Could not create account.'));
        return;
      }
      setShowCreateModal(false);
      setRoleTab(newRoleType === 'sub_admin' ? 'sub_admin' : 'cr');
    } finally {
      setCreateBusy(false);
    }
  };

  const handleSaveEditedTabs = async () => {
    if (!editingSubAdmin) return;
    if (editTabs.length === 0) return;
    setEditBusy(true);
    try {
      const res = await runAction(
        {
          action: 'update_sub_admin_permissions',
          user_id: editingSubAdmin.id,
          allowed_tabs: editTabs,
        },
        `Updated tab permissions for ${editingSubAdmin.full_name} (${editTabs.length} visible).`,
        'success'
      );
      if (res?.ok) {
        setEditingSubAdmin(null);
      }
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      {isCourseRep ? (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[10.5px] sm:text-xs text-slate-400 truncate">Students</div>
            <div className="text-xl sm:text-2xl font-bold mct-text-primary mt-0.5 sm:mt-1">
              {studentAccounts.length}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Registered on portal</div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[10.5px] sm:text-xs text-slate-400 truncate">Bound</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{boundStudents}</div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">1-device locked</div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[10.5px] sm:text-xs text-slate-400 truncate">Unbound</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">
              {Math.max(0, studentAccounts.length - boundStudents)}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Locks on next sign-in</div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Students</div>
            <div className="text-xl sm:text-2xl font-bold mct-text-primary mt-0.5 sm:mt-1">
              {studentAccounts.length}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">{boundStudents} bound phones</div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Course Reps</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{crAccounts.length}</div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Authorized reps</div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Sub-Admins</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{subAdminAccounts.length}</div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Custom tab access</div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Total Accounts</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{users.length}</div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Deleted go to Trash</div>
          </div>
        </div>
      )}

      {/* Sub-Tabs, Search & + Create Account Button */}
      <div className="rounded-2xl mct-surface p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {isCourseRep ? (
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 mct-text-primary" />
              Student Accounts ({studentAccounts.length})
            </div>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5 sm:flex-wrap">
              {(
                [
                  { id: 'student', label: `Students (${studentAccounts.length})` },
                  { id: 'cr', label: `Course Reps (${crAccounts.length})` },
                  { id: 'sub_admin', label: `Sub-Admins (${subAdminAccounts.length})` },
                  { id: 'all', label: `All (${users.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRoleTab(t.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                    roleTab === t.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setOnlyOnline((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold shrink-0 ${
                onlyOnline ? 'mct-btn-primary' : 'mct-btn-tinted'
              }`}
              title="Filter to accounts active in the last 5 minutes"
            >
              <span
                className="w-2 h-2 rounded-full animate-pulse"
                style={{ backgroundColor: onlyOnline ? '#ffffff' : 'var(--mct-primary-text)' }}
              />
              Online ({onlineStudentsCount})
            </button>

            <div className="relative flex-1 min-w-[160px] lg:w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, device..."
                className="w-full pl-10 pr-3 py-2 rounded-xl mct-input text-xs"
              />
            </div>

            {isPrimarySuperAdmin && (
              <button
                type="button"
                onClick={openCreateModal}
                title="Create Course Rep or Sub-Admin Account"
                aria-label="Create Course Rep or Sub-Admin Account"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-xl mct-btn-primary text-xs font-bold shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span className="hidden sm:inline">Add Staff</span>
              </button>
            )}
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
              const presence = getPresenceStatus(u.last_seen_at, effectiveNow);
              const isSelf = u.id === currentUserId;
              const isSub = u.role === 'super_admin' && Boolean(u.is_sub_admin);
              const isPrimaryRow = u.role === 'super_admin' && !u.is_sub_admin;
              const displayName = isPrimaryRow ? 'Super Admin' : u.full_name;
              const allowedList = u.allowed_tabs || [];
              const restrictedCount = Math.max(0, ALL_TAB_KEYS.length - allowedList.length);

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
                        {isPrimaryRow
                          ? 'SUPER ADMIN'
                          : isSub
                          ? 'SUB-ADMIN'
                          : u.role === 'cr'
                          ? 'COURSE REP'
                          : 'STUDENT'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          presence.isOnline ? 'mct-badge-primary' : 'mct-badge-muted'
                        }`}
                      >
                        {presence.isOnline && (
                          <span
                            className="w-1.5 h-1.5 rounded-full animate-pulse"
                            style={{ backgroundColor: 'var(--mct-primary-text)' }}
                          />
                        )}
                        {presence.isOnline
                          ? presence.label === 'Active now'
                            ? 'Online now'
                            : `Online • ${presence.label}`
                          : `Last seen ${presence.label}`}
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
                        {isPrimaryRow
                          ? 'Multi-Device Enabled (Primary Admin Only)'
                          : u.device_fingerprint
                          ? `Bound to ${u.device_label || 'Phone'} (DEV-${u.device_fingerprint
                              .slice(0, 8)
                              .toUpperCase()})`
                          : 'Unbound (locks automatically on next sign-in)'}
                      </span>
                    </div>

                    {/* Sub-Admin Tab Permission Pills */}
                    {isSub && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        {allowedList.map((k) => {
                          const def = ADMIN_TAB_DEFS.find((d) => d.key === k);
                          return (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-md mct-badge-muted text-[10px] font-medium"
                            >
                              {def?.label.split('&')[0].trim() || k}
                            </span>
                          );
                        })}
                        {restrictedCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md mct-badge-danger text-[10px] font-semibold">
                            <Lock className="w-2.5 h-2.5" />
                            {restrictedCount} restricted
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {!isSelf && !isPrimaryRow && (
                    <div className="flex items-center gap-2 w-full sm:w-auto sm:shrink-0 flex-wrap">
                      {isSub && isPrimarySuperAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSubAdmin(u);
                            setEditTabs([...(u.allowed_tabs || [])]);
                          }}
                          title="Edit Allowed Tabs"
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg mct-btn-tinted text-xs font-semibold"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          Edit Tabs
                        </button>
                      )}
                      {u.device_fingerprint && (
                        <button
                          type="button"
                          onClick={() => onUnbindDevice(u)}
                          title="Reset Bound Phone"
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg mct-btn-tinted text-xs font-semibold"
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
                              isCourseRep
                                ? `Remove student account "${u.full_name}" (${u.reg_no || u.email})? Admin can restore it later from Trash.`
                                : `Move "${u.full_name}" (${u.reg_no || u.email}) to Trash? You can restore this account later from the Trash tab.`
                            )
                          ) {
                            return;
                          }
                          onDeleteAccount(u);
                        }}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg mct-btn-danger text-xs font-semibold"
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

      {/* ==================== CREATE COURSE REP / SUB-ADMIN MODAL ==================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 mct-text-primary" />
                  Create Staff Account
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Add a new Course Rep or Sub-Admin with custom tab restrictions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg mct-btn-ghost"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl mct-badge-danger text-xs font-medium">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {/* Role Segmented Switcher */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewRoleType('cr')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    newRoleType === 'cr' ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  Course Rep
                </button>
                <button
                  type="button"
                  onClick={() => setNewRoleType('sub_admin')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    newRoleType === 'sub_admin' ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  Sub-Admin
                </button>
              </div>

              <div className="space-y-2.5">
                <input
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3.5 py-2.5 rounded-xl mct-input text-xs"
                />
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email Address (for login)"
                  className="w-full px-3.5 py-2.5 rounded-xl mct-input text-xs"
                />
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="Phone / WhatsApp (Optional)"
                  className="w-full px-3.5 py-2.5 rounded-xl mct-input text-xs"
                />
                <div className="relative">
                  <input
                    required
                    minLength={6}
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Initial Password (min. 6 characters)"
                    className="w-full pl-3.5 pr-11 py-2.5 rounded-xl mct-input text-xs"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowNewPassword((p) => !p)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg mct-btn-ghost"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Sub-Admin Tab Permissions Picker */}
              {newRoleType === 'sub_admin' && (
                <div className="rounded-xl mct-inset p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="text-xs font-bold text-white">
                        Sub-Admin Tab Permissions
                      </div>
                      <div className="text-[11px] text-slate-400">
                        <strong className="mct-text-primary">{newAllowedTabs.length}</strong> visible •{' '}
                        <strong className="text-rose-400">
                          {ALL_TAB_KEYS.length - newAllowedTabs.length}
                        </strong>{' '}
                        restricted
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setNewAllowedTabs([...DEFAULT_SUB_ADMIN_TABS])}
                        className="px-2 py-1 rounded-lg mct-btn-tinted font-medium"
                      >
                        Default
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewAllowedTabs([...ALL_TAB_KEYS])}
                        className="px-2 py-1 rounded-lg mct-btn-ghost font-medium"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewAllowedTabs(['schedule', 'attendance'])}
                        className="px-2 py-1 rounded-lg mct-btn-ghost font-medium"
                      >
                        Minimal
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ADMIN_TAB_DEFS.map((def) => {
                      const allowed = newAllowedTabs.includes(def.key);
                      return (
                        <button
                          key={def.key}
                          type="button"
                          onClick={() => toggleTabChoice(newAllowedTabs, setNewAllowedTabs, def.key)}
                          className={`text-left p-2.5 rounded-xl border transition flex items-start gap-2 cursor-pointer ${
                            allowed
                              ? 'mct-bg-primary-soft mct-border-primary'
                              : 'mct-surface opacity-70'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-md flex items-center justify-center shrink-0 border ${
                              allowed
                                ? 'mct-badge-solid border-transparent'
                                : 'border-white/20 text-transparent'
                            }`}
                          >
                            {allowed ? <Check className="w-3 h-3 stroke-[3]" /> : null}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {def.label}
                            </div>
                            <div className="text-[10px] text-slate-400 leading-snug">
                              {allowed ? def.desc : 'Restricted (hidden from sidebar & blocked)'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl mct-btn-ghost text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="px-5 py-2 rounded-xl mct-btn-primary text-xs font-bold"
                >
                  {createBusy
                    ? 'Creating...'
                    : newRoleType === 'sub_admin'
                    ? 'Create Sub-Admin'
                    : 'Create Course Rep'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== EDIT SUB-ADMIN PERMISSIONS MODAL ==================== */}
      {editingSubAdmin && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 mct-text-primary" />
                  Edit Tab Access — {editingSubAdmin.full_name}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Toggle which Admin tabs are visible to this Sub-Admin ({editTabs.length} visible,{' '}
                  {ALL_TAB_KEYS.length - editTabs.length} restricted).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSubAdmin(null)}
                className="p-1.5 rounded-lg mct-btn-ghost"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ADMIN_TAB_DEFS.map((def) => {
                const allowed = editTabs.includes(def.key);
                return (
                  <button
                    key={def.key}
                    type="button"
                    onClick={() => toggleTabChoice(editTabs, setEditTabs, def.key)}
                    className={`text-left p-2.5 rounded-xl border transition flex items-start gap-2 cursor-pointer ${
                      allowed
                        ? 'mct-bg-primary-soft mct-border-primary'
                        : 'mct-inset opacity-75'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-md flex items-center justify-center shrink-0 border ${
                        allowed
                          ? 'mct-badge-solid border-transparent'
                          : 'border-white/20 text-transparent'
                      }`}
                    >
                      {allowed ? <Check className="w-3 h-3 stroke-[3]" /> : null}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {def.label}
                      </div>
                      <div className="text-[10px] text-slate-400 leading-snug">
                        {allowed ? 'Visible' : 'Restricted'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingSubAdmin(null)}
                className="px-4 py-2 rounded-xl mct-btn-ghost text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={editBusy || editTabs.length === 0}
                onClick={() => void handleSaveEditedTabs()}
                className="px-5 py-2 rounded-xl mct-btn-primary text-xs font-bold"
              >
                {editBusy ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
