import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  PlusCircle,
  Power,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { fetchPrivatePaymentReceipt, type PortalKind } from '../lib/api';
import { exportPaymentSubmissionsCsv } from '../lib/csv';
import { exportPaymentSubmissionsPdf } from '../lib/pdf';
import { formatNaira } from '../lib/receipt';
import type { SystemSoundType } from '../lib/sound';
import type {
  PaymentCategory,
  PaymentItem,
  PaymentSubmission,
  PaymentSubmissionStatus,
} from '../types';

interface StaffPaymentsPanelProps {
  portal: PortalKind;
  isSuperAdmin: boolean;
  staffLabel: string;
  items: PaymentItem[];
  submissions: PaymentSubmission[];
  runAction: (
    payload: Record<string, unknown>,
    successMsg: string,
    sound?: SystemSoundType
  ) => Promise<Record<string, unknown> | null>;
}

export const StaffPaymentsPanel: React.FC<StaffPaymentsPanelProps> = ({
  portal,
  isSuperAdmin,
  staffLabel,
  items,
  submissions,
  runAction,
}) => {
  // Create Payment / Textbook Item Form
  const [category, setCategory] = useState<PaymentCategory>('textbook');
  const [courseCode, setCourseCode] = useState('');
  const [title, setTitle] = useState('');
  const [amountNgn, setAmountNgn] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [deadline, setDeadline] = useState('');
  const [description, setDescription] = useState('');

  // Triage Queue Filters
  const [statusFilter, setStatusFilter] = useState<
    'needs_review' | 'approved' | 'rejected' | 'all'
  >('needs_review');
  const [itemFilter, setItemFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [copiedRefId, setCopiedRefId] = useState<string | null>(null);

  // Private Receipt Lightbox
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<{
    sub: PaymentSubmission;
    itemTitle: string;
    mime: string;
    dataUrl: string;
  } | null>(null);

  const itemMap = useMemo(() => {
    const map = new Map<string, PaymentItem>();
    for (const i of items) map.set(i.id, i);
    return map;
  }, [items]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submissions.filter((s) => {
      if (itemFilter !== 'all' && s.item_id !== itemFilter) return false;
      if (statusFilter === 'needs_review' && s.status !== 'pending' && s.status !== 'under_review') {
        return false;
      }
      if (statusFilter === 'approved' && s.status !== 'approved') return false;
      if (statusFilter === 'rejected' && s.status !== 'rejected') return false;
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.reg_no.toLowerCase().includes(q) ||
        s.sender_name.toLowerCase().includes(q) ||
        s.transaction_ref.toLowerCase().includes(q)
      );
    });
  }, [submissions, itemFilter, statusFilter, searchQuery]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await runAction(
      {
        action: 'create_payment_item',
        item: {
          category,
          course_code: category === 'textbook' ? courseCode.trim().toUpperCase() : null,
          title: title.trim(),
          amount_ngn: parseInt(amountNgn.replace(/\D/g, ''), 10) || 0,
          bank_name: bankName.trim(),
          account_number: accountNumber.trim(),
          account_name: accountName.trim(),
          deadline: deadline || null,
          description: description.trim() || null,
        },
      },
      `Published "${title.trim()}" for student payment & receipt upload.`
    );
    if (res?.ok) {
      setTitle('');
      setCourseCode('');
      setAmountNgn('');
      setDeadline('');
      setDescription('');
    }
  };

  const handleReview = async (sub: PaymentSubmission, status: PaymentSubmissionStatus) => {
    const note = (reviewNotes[sub.id] || '').trim();
    if (status === 'rejected' && !note) {
      await runAction(
        {
          action: 'review_payment',
          submission_id: sub.id,
          status,
          review_note: 'Receipt unclear or unconfirmed — please upload a clear receipt.',
        },
        `Rejected ${sub.full_name}'s receipt.`,
        'alert'
      );
      return;
    }
    await runAction(
      {
        action: 'review_payment',
        submission_id: sub.id,
        status,
        review_note: note || null,
      },
      status === 'approved'
        ? `Verified & approved ${sub.full_name} (${sub.reg_no}).`
        : status === 'under_review'
        ? `Marked ${sub.full_name}'s transfer as Under Review.`
        : `Rejected ${sub.full_name}'s receipt.`,
      status === 'rejected' ? 'alert' : 'success'
    );
    if (activeReceipt?.sub.id === sub.id) {
      setActiveReceipt(null);
    }
  };

  const handleOpenReceipt = async (sub: PaymentSubmission) => {
    setLoadingReceiptId(sub.id);
    try {
      const res = await fetchPrivatePaymentReceipt(portal, sub.id);
      if (res.ok && res.data_url) {
        setActiveReceipt({
          sub,
          itemTitle: itemMap.get(sub.item_id)?.title || 'Payment Receipt',
          mime: res.receipt_mime || sub.receipt_mime,
          dataUrl: res.data_url,
        });
      }
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const handleCopyRef = async (id: string, ref: string) => {
    try {
      await navigator.clipboard.writeText(ref);
      setCopiedRefId(id);
      window.setTimeout(() => setCopiedRefId(null), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const needsReviewCount = submissions.filter(
    (s) => s.status === 'pending' || s.status === 'under_review'
  ).length;
  const approvedTotalNgn = submissions
    .filter((s) => s.status === 'approved')
    .reduce((sum, s) => sum + (Number(s.amount_paid) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Top Overview Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Published Items</div>
          <div className="text-2xl font-bold text-white mt-1">{items.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {items.filter((i) => i.is_active).length} open for payment
          </div>
        </div>
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Awaiting Verification</div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{needsReviewCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Pending + NIP delay</div>
        </div>
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Verified Receipts</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">
            {submissions.filter((s) => s.status === 'approved').length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">SHA-256 duplicate-checked</div>
        </div>
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Verified Total</div>
          <div className="text-xl font-bold font-mono text-sky-400 mt-1">
            {formatNaira(approvedTotalNgn)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Approved transfers</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN (5 cols): Create & Manage Textbooks / Portal Verification Fees */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleCreateItem}
            className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3.5"
          >
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-emerald-400" />
              Add Textbook or Verification Fee
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCategory('textbook')}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 ${
                  category === 'textbook'
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Course Textbook
              </button>
              <button
                type="button"
                onClick={() => setCategory('portal_dues')}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 ${
                  category === 'portal_dues'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Portal / Dept Fee
              </button>
            </div>

            {category === 'textbook' && (
              <input
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="Course Code (e.g. MCT 201)"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono uppercase text-white"
              />
            )}

            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                category === 'textbook'
                  ? 'Textbook / Manual Title (e.g. Mechatronics Lab Manual)'
                  : 'Fee Title (e.g. MCT Departmental Verification Dues)'
              }
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                type="number"
                min={50}
                value={amountNgn}
                onChange={(e) => setAmountNgn(e.target.value)}
                placeholder="Price in Naira (₦)"
                className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
              />
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                title="Optional payment deadline"
                className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Bank Name (e.g. OPay / UBA)"
                className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <input
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="10-Digit Account No."
                className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
              />
            </div>

            <input
              required
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Receiving Account Name"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />

            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note for students (e.g. Include Reg No in transfer narration)"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
            >
              Publish Item to Student Portal
            </button>
          </form>

          {/* Existing Published Items */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">Published Payment & Textbook Items</h3>
            {items.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No payment or textbook items created yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {items.map((item) => {
                  const itemSubs = submissions.filter((s) => s.item_id === item.id);
                  const itemApproved = itemSubs.filter((s) => s.status === 'approved');
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-bold">
                              {item.category === 'textbook'
                                ? item.course_code || 'TEXTBOOK'
                                : 'PORTAL DUES'}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                                item.is_active
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {item.is_active ? 'OPEN' : 'CLOSED'}
                            </span>
                          </div>
                          <div className="font-bold text-white mt-1">{item.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {formatNaira(item.amount_ngn)} • {item.bank_name} ({item.account_number}
                            )
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-emerald-400 font-bold">
                            {itemApproved.length} verified
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {itemSubs.length} total uploads
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              { action: 'toggle_payment_item', item_id: item.id },
                              `${item.is_active ? 'Closed' : 'Re-opened'} "${item.title}".`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200"
                        >
                          <Power className="w-3 h-3" />
                          {item.is_active ? 'Close Collection' : 'Re-open'}
                        </button>

                        <button
                          type="button"
                          disabled={itemSubs.length === 0}
                          onClick={() => exportPaymentSubmissionsCsv(item.title, itemSubs)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 disabled:opacity-40"
                        >
                          <FileSpreadsheet className="w-3 h-3 text-sky-400" />
                          CSV
                        </button>

                        <button
                          type="button"
                          disabled={itemSubs.length === 0}
                          onClick={() =>
                            exportPaymentSubmissionsPdf(
                              item.title,
                              itemSubs,
                              staffLabel,
                              item,
                              isSuperAdmin ? 'amber' : 'sky'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/30 text-[11px] font-semibold text-sky-300 disabled:opacity-40"
                        >
                          <FileText className="w-3 h-3" />
                          PDF
                        </button>

                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                { action: 'delete_payment_item', item_id: item.id },
                                `Deleted "${item.title}".`,
                                'alert'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] text-rose-300 ml-auto"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Fast Receipt Verification & Triage Queue */}
        <div className="lg:col-span-7 rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-sky-400" />
                Receipt Verification Triage Queue ({filteredSubmissions.length})
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Receipts are stored privately behind authenticated staff access and checked with
                SHA-256 duplicate detection.
              </p>
            </div>

            {filteredSubmissions.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    exportPaymentSubmissionsCsv(
                      itemFilter === 'all'
                        ? 'All_Filtered_Payments'
                        : itemMap.get(itemFilter)?.title || 'Filtered_Payments',
                      filteredSubmissions
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportPaymentSubmissionsPdf(
                      itemFilter === 'all'
                        ? 'All Filtered Payments'
                        : itemMap.get(itemFilter)?.title || 'Filtered Payments',
                      filteredSubmissions,
                      staffLabel,
                      itemFilter === 'all' ? null : itemMap.get(itemFilter) || null,
                      isSuperAdmin ? 'amber' : 'sky'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            )}
          </div>

          {/* Filter Pills + Item Dropdown + Search */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'needs_review', label: `Needs Review (${needsReviewCount})` },
                { id: 'approved', label: 'Approved' },
                { id: 'rejected', label: 'Rejected' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  statusFilter === f.id
                    ? 'bg-sky-600 border-sky-500 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}

            <select
              value={itemFilter}
              onChange={(e) => setItemFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 ml-auto"
            >
              <option value="all">All Items</option>
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.course_code ? `${it.course_code} — ` : ''}
                  {it.title}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student name, Reg No, sender account name, or Session ID..."
              className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />
          </div>

          {/* Triage Cards */}
          {filteredSubmissions.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No payment receipts match the current filter.
            </div>
          ) : (
            <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
              {filteredSubmissions.map((sub) => {
                const item = itemMap.get(sub.item_id);
                return (
                  <div
                    key={sub.id}
                    className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="font-bold text-white text-sm">{sub.full_name}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {sub.reg_no}
                          {sub.student_phone ? ` • Tel: ${sub.student_phone}` : ''}
                        </div>
                        <div className="text-sky-300 font-semibold pt-0.5">
                          {item?.course_code ? `[${item.course_code}] ` : ''}
                          {item?.title || 'Payment Item'} •{' '}
                          <span className="font-mono text-emerald-400">
                            {formatNaira(sub.amount_paid)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            sub.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : sub.status === 'rejected'
                              ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              : sub.status === 'under_review'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                          }`}
                        >
                          {sub.status.replace('_', ' ')}
                        </span>

                        <button
                          type="button"
                          disabled={loadingReceiptId === sub.id}
                          onClick={() => void handleOpenReceipt(sub)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold"
                        >
                          {loadingReceiptId === sub.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5 text-sky-400" />
                          )}
                          View Receipt
                        </button>
                      </div>
                    </div>

                    {/* Transfer Metadata Box */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/80 text-[11px]">
                      <div>
                        <span className="text-slate-500">Sender Name: </span>
                        <strong className="text-slate-200">{sub.sender_name}</strong>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <div className="truncate">
                          <span className="text-slate-500">Ref / Session ID: </span>
                          <strong className="font-mono text-emerald-300">
                            {sub.transaction_ref}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyRef(sub.id, sub.transaction_ref)}
                          className="text-slate-400 hover:text-white shrink-0"
                          title="Copy Session ID"
                        >
                          {copiedRefId === sub.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Optional Note + 1-Click Triage Buttons */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        value={reviewNotes[sub.id] ?? sub.review_note ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        placeholder="Optional note / rejection reason..."
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleReview(sub, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReview(sub, 'under_review')}
                          title="Mark Under Review (NIP Bank Delay)"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-semibold"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          NIP Hold
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReview(sub, 'rejected')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* PRIVATE RECEIPT INSPECTION LIGHTBOX MODAL */}
      {activeReceipt && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {activeReceipt.sub.full_name} ({activeReceipt.sub.reg_no})
                </h3>
                <p className="text-xs text-slate-400">
                  {activeReceipt.itemTitle} • Sender:{' '}
                  <strong className="text-white">{activeReceipt.sub.sender_name}</strong> • Ref:{' '}
                  <span className="font-mono text-emerald-300">
                    {activeReceipt.sub.transaction_ref}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[64vh] overflow-auto rounded-xl bg-slate-950 border border-slate-800 p-2 flex items-center justify-center">
              {activeReceipt.mime === 'application/pdf' ? (
                <iframe
                  src={activeReceipt.dataUrl}
                  title="Student Receipt PDF"
                  className="w-full h-[60vh] rounded"
                />
              ) : (
                <img
                  src={activeReceipt.dataUrl}
                  alt="Student Payment Receipt"
                  className="max-w-full max-h-[60vh] object-contain rounded"
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleReview(activeReceipt.sub, 'approved')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                Approve Receipt
              </button>
              <button
                type="button"
                onClick={() => void handleReview(activeReceipt.sub, 'under_review')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-xs font-semibold"
              >
                <Clock className="w-4 h-4" />
                Under Review (NIP Delay)
              </button>
              <button
                type="button"
                onClick={() => void handleReview(activeReceipt.sub, 'rejected')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-xs font-semibold"
              >
                <XCircle className="w-4 h-4" />
                Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
