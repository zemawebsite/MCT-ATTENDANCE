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
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 truncate">Published</div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{items.length}</div>
          <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">
            {items.filter((i) => i.is_active).length} open for payment
          </div>
        </div>
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 truncate">Pending Review</div>
          <div className={`text-xl sm:text-2xl font-bold mt-0.5 sm:mt-1 ${needsReviewCount > 0 ? 'mct-text-primary' : 'text-white'}`}>
            {needsReviewCount}
          </div>
          <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Pending + NIP delay</div>
        </div>
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 truncate">Verified</div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">
            {submissions.filter((s) => s.status === 'approved').length}
          </div>
          <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">SHA-256 checked</div>
        </div>
        <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 truncate">Verified Total</div>
          <div className="text-base sm:text-xl font-bold font-mono mct-text-primary mt-1 truncate">
            {formatNaira(approvedTotalNgn)}
          </div>
          <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Approved transfers</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN (5 cols): Create & Manage Textbooks / Portal Verification Fees */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleCreateItem}
            className="rounded-2xl mct-surface p-5 space-y-3.5"
          >
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <PlusCircle className="w-4 h-4 mct-text-primary" />
              Add Textbook or Verification Fee
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCategory('textbook')}
                className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  category === 'textbook' ? 'mct-btn-tinted' : 'mct-btn-ghost text-slate-400'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Course Textbook
              </button>
              <button
                type="button"
                onClick={() => setCategory('portal_dues')}
                className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  category === 'portal_dues' ? 'mct-btn-tinted' : 'mct-btn-ghost text-slate-400'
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
                className="w-full px-3.5 py-2 rounded-xl mct-input text-xs font-mono uppercase"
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
              className="w-full px-3.5 py-2 rounded-xl mct-input text-xs"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                type="number"
                min={50}
                value={amountNgn}
                onChange={(e) => setAmountNgn(e.target.value)}
                placeholder="Price (₦)"
                className="w-full min-w-0 px-3 py-2.5 rounded-xl mct-input text-xs font-mono"
              />
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                title="Optional payment deadline"
                className="w-full min-w-0 px-3 py-2.5 rounded-xl mct-input text-xs text-slate-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Bank (OPay/UBA)"
                className="w-full min-w-0 px-3 py-2.5 rounded-xl mct-input text-xs"
              />
              <input
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="10-Digit Acct"
                className="w-full min-w-0 px-3 py-2.5 rounded-xl mct-input text-xs font-mono"
              />
            </div>

            <input
              required
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Receiving Account Name"
              className="w-full px-3.5 py-2 rounded-xl mct-input text-xs"
            />

            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note for students (e.g. Include Reg No in transfer narration)"
              className="w-full px-3.5 py-2 rounded-xl mct-input text-xs"
            />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl mct-btn-primary text-xs font-semibold"
            >
              Publish Item to Student Portal
            </button>
          </form>

          {/* Existing Published Items */}
          <div className="rounded-2xl mct-surface p-5 space-y-3">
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
                      className="p-3.5 rounded-xl mct-inset space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded mct-badge-primary font-bold">
                              {item.category === 'textbook'
                                ? item.course_code || 'TEXTBOOK'
                                : 'PORTAL DUES'}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                                item.is_active ? 'mct-badge-primary' : 'mct-badge-muted'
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
                          <div className="mct-text-primary font-bold">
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-ghost text-[11px] font-medium"
                        >
                          <Power className="w-3 h-3" />
                          {item.is_active ? 'Close' : 'Re-open'}
                        </button>

                        <button
                          type="button"
                          disabled={itemSubs.length === 0}
                          onClick={() => exportPaymentSubmissionsCsv(item.title, itemSubs)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-tinted text-[11px] font-semibold"
                        >
                          <FileSpreadsheet className="w-3 h-3" />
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-primary text-[11px] font-semibold"
                        >
                          <FileText className="w-3 h-3" />
                          PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const warn =
                              itemSubs.length > 0
                                ? `Delete "${item.title}" and all ${itemSubs.length} uploaded student receipt(s)? This cannot be undone.`
                                : `Delete "${item.title}"? This cannot be undone.`;
                            if (!window.confirm(warn)) return;
                            void runAction(
                              { action: 'delete_payment_item', item_id: item.id },
                              `Deleted "${item.title}".`,
                              'alert'
                            );
                          }}
                          title={`Delete "${item.title}"`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-danger text-[11px] font-semibold sm:ml-auto"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Fast Receipt Verification & Triage Queue */}
        <div className="lg:col-span-7 rounded-2xl mct-surface p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 mct-text-primary" />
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl mct-btn-tinted text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl mct-btn-primary text-xs font-semibold"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            )}
          </div>

          {/* Filter Pills + Item Dropdown + Search */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5 sm:flex-wrap">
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                    statusFilter === f.id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              value={itemFilter}
              onChange={(e) => setItemFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 rounded-xl mct-input text-xs"
            >
              <option value="all">All Payment Items</option>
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
              className="w-full pl-10 pr-3.5 py-2 rounded-xl mct-input text-xs"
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
                    className="p-4 rounded-xl mct-inset space-y-3 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="font-bold text-white text-sm">{sub.full_name}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {sub.reg_no}
                          {sub.student_phone ? ` • Tel: ${sub.student_phone}` : ''}
                        </div>
                        <div className="text-slate-200 font-semibold pt-0.5">
                          {item?.course_code ? `[${item.course_code}] ` : ''}
                          {item?.title || 'Payment Item'} •{' '}
                          <span className="font-mono mct-text-primary">
                            {formatNaira(sub.amount_paid)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            sub.status === 'approved'
                              ? 'mct-badge-primary'
                              : sub.status === 'rejected'
                              ? 'mct-badge-danger'
                              : 'mct-badge-muted'
                          }`}
                        >
                          {sub.status.replace('_', ' ')}
                        </span>

                        <button
                          type="button"
                          disabled={loadingReceiptId === sub.id}
                          onClick={() => void handleOpenReceipt(sub)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg mct-btn-tinted font-semibold"
                        >
                          {loadingReceiptId === sub.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          View Receipt
                        </button>
                      </div>
                    </div>

                    {/* Transfer Metadata Box */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/5 text-[11px]">
                      <div className="min-w-0 break-words">
                        <span className="text-slate-500">Sender: </span>
                        <strong className="text-slate-200">{sub.sender_name}</strong>
                      </div>
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="min-w-0 truncate">
                          <span className="text-slate-500">Ref: </span>
                          <strong className="font-mono mct-text-primary">
                            {sub.transaction_ref}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyRef(sub.id, sub.transaction_ref)}
                          className="text-slate-400 hover:text-white shrink-0 p-1 cursor-pointer"
                          title="Copy Session ID"
                        >
                          {copiedRefId === sub.id ? (
                            <Check className="w-3.5 h-3.5 mct-text-primary" />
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
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg mct-input text-xs"
                      />
                      <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleReview(sub, 'approved')}
                          className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg mct-btn-primary text-[11px] sm:text-xs font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReview(sub, 'under_review')}
                          title="Mark Under Review (NIP Bank Delay)"
                          className="inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 py-2 sm:py-1.5 rounded-lg mct-btn-tinted text-[11px] sm:text-xs font-semibold"
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Hold</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReview(sub, 'rejected')}
                          className="inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 py-2 sm:py-1.5 rounded-lg mct-btn-danger text-[11px] sm:text-xs font-semibold"
                        >
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Reject</span>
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
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {activeReceipt.sub.full_name} ({activeReceipt.sub.reg_no})
                </h3>
                <p className="text-xs text-slate-400 break-words">
                  {activeReceipt.itemTitle} • Sender:{' '}
                  <strong className="text-white">{activeReceipt.sub.sender_name}</strong> • Ref:{' '}
                  <span className="font-mono mct-text-primary break-all">
                    {activeReceipt.sub.transaction_ref}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="p-1.5 rounded-lg mct-btn-ghost shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[55dvh] sm:max-h-[62vh] overflow-auto rounded-xl mct-inset p-2 flex items-center justify-center">
              {activeReceipt.mime === 'application/pdf' ? (
                <iframe
                  src={activeReceipt.dataUrl}
                  title="Student Receipt PDF"
                  className="w-full h-[52dvh] sm:h-[58vh] rounded"
                />
              ) : (
                <img
                  src={activeReceipt.dataUrl}
                  alt="Student Payment Receipt"
                  className="max-w-full max-h-[52dvh] sm:max-h-[58vh] object-contain rounded"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:flex sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleReview(activeReceipt.sub, 'approved')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl mct-btn-primary text-xs font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                Approve Receipt
              </button>
              <button
                type="button"
                onClick={() => void handleReview(activeReceipt.sub, 'under_review')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
              >
                <Clock className="w-4 h-4" />
                Under Review (NIP Delay)
              </button>
              <button
                type="button"
                onClick={() => void handleReview(activeReceipt.sub, 'rejected')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl mct-btn-danger text-xs font-semibold"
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
