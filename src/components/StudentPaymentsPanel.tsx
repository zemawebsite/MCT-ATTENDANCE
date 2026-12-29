import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { fetchPrivatePaymentReceipt, submitPaymentReceiptRequest } from '../lib/api';
import { exportStudentPaymentsClearancePdf } from '../lib/pdf';
import {
  formatNaira,
  prepareReceiptForUpload,
  type PreparedReceiptFile,
} from '../lib/receipt';
import type { PaymentItem, PaymentSubmission, UserProfile } from '../types';

interface StudentPaymentsPanelProps {
  user: UserProfile;
  items: PaymentItem[];
  submissions: PaymentSubmission[];
  onRefresh: () => Promise<void>;
}

export const StudentPaymentsPanel: React.FC<StudentPaymentsPanelProps> = ({
  user,
  items,
  submissions,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<'all' | 'portal_dues' | 'textbook'>('all');
  const [activeItem, setActiveItem] = useState<PaymentItem | null>(null);
  const [copiedAcct, setCopiedAcct] = useState(false);

  // Submission form state
  const [senderName, setSenderName] = useState('');
  const [txRef, setTxRef] = useState('');
  const [preparedFile, setPreparedFile] = useState<PreparedReceiptFile | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Private receipt preview modal
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{
    title: string;
    mime: string;
    dataUrl: string;
  } | null>(null);

  const subByItem = useMemo(() => {
    const map = new Map<string, PaymentSubmission>();
    for (const s of submissions) {
      map.set(s.item_id, s);
    }
    return map;
  }, [submissions]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      const hasSub = subByItem.has(item.id);
      if (!item.is_active && !hasSub) return false;
      if (filter !== 'all' && item.category !== filter) return false;
      return true;
    });
  }, [items, filter, subByItem]);

  const verifiedCount = submissions.filter((s) => s.status === 'approved').length;
  const pendingCount = submissions.filter(
    (s) => s.status === 'pending' || s.status === 'under_review'
  ).length;

  const openPaymentModal = (item: PaymentItem) => {
    const existing = subByItem.get(item.id);
    setActiveItem(item);
    setSenderName(existing?.sender_name || '');
    setTxRef(existing?.transaction_ref || '');
    setPreparedFile(null);
    setFormError(null);
    setFormSuccess(null);
    setCopiedAcct(false);
  };

  const handleCopyAccount = async (acct: string) => {
    try {
      await navigator.clipboard.writeText(acct);
      setCopiedAcct(true);
      window.setTimeout(() => setCopiedAcct(false), 2000);
    } catch {
      // Ignore clipboard permission blocks
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setCompressing(true);
    try {
      const prepared = await prepareReceiptForUpload(file);
      setPreparedFile(prepared);
    } catch (err) {
      setPreparedFile(null);
      setFormError(err instanceof Error ? err.message : 'Unable to read receipt file.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    setFormError(null);
    setFormSuccess(null);

    if (!preparedFile) {
      setFormError('Please attach your bank transfer receipt screenshot or PDF.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPaymentReceiptRequest({
        item_id: activeItem.id,
        sender_name: senderName.trim(),
        transaction_ref: txRef.trim(),
        file_hash: preparedFile.fileHash,
        receipt_data_url: preparedFile.dataUrl,
        receipt_mime: preparedFile.mimeType,
        receipt_filename: preparedFile.fileName,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not submit payment receipt.');
        return;
      }
      await onRefresh();
      setFormSuccess(
        'Receipt submitted to your Course Rep for verification! You will see the status update here once approved.'
      );
      setPreparedFile(null);
    } catch {
      setFormError('Network error while uploading receipt. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewOwnReceipt = async (item: PaymentItem, sub: PaymentSubmission) => {
    setPreviewLoadingId(sub.id);
    try {
      const res = await fetchPrivatePaymentReceipt('student', sub.id);
      if (res.ok && res.data_url) {
        setPreviewReceipt({
          title: item.title,
          mime: res.receipt_mime || sub.receipt_mime,
          dataUrl: res.data_url,
        });
      }
    } finally {
      setPreviewLoadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="rounded-2xl mct-surface-hero p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 mct-text-primary shrink-0" />
              Payments & Textbooks
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Official MCT bank details &amp; receipt upload for Course Rep verification.
            </p>
          </div>
          {submissions.length > 0 && (
            <button
              type="button"
              onClick={() => exportStudentPaymentsClearancePdf(user, items, submissions)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-btn-primary text-xs font-semibold shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
          <div className="rounded-xl mct-inset p-2.5 sm:p-3 min-w-0">
            <div className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">Available</div>
            <div className="text-lg sm:text-xl font-bold text-white mt-0.5">{visibleItems.length}</div>
          </div>
          <div className="rounded-xl mct-inset p-2.5 sm:p-3 min-w-0">
            <div className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">In Review</div>
            <div className="text-lg sm:text-xl font-bold text-slate-200 mt-0.5">{pendingCount}</div>
          </div>
          <div className="rounded-xl mct-inset p-2.5 sm:p-3 min-w-0">
            <div className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">Verified</div>
            <div className="text-lg sm:text-xl font-bold mct-text-primary mt-0.5">{verifiedCount}</div>
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto mct-no-scrollbar pb-0.5">
        {(
          [
            { id: 'all', label: 'All Items' },
            { id: 'portal_dues', label: 'Portal / Dept Dues' },
            { id: 'textbook', label: 'Course Textbooks' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              filter === tab.id ? 'mct-btn-primary' : 'mct-btn-ghost'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Items List */}
      {visibleItems.length === 0 ? (
        <div className="rounded-2xl mct-surface p-8 text-center text-sm text-slate-400">
          No payment or textbook items posted by your Course Rep yet.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            const sub = subByItem.get(item.id);
            const isTextbook = item.category === 'textbook';

            return (
              <div key={item.id} className="rounded-2xl mct-surface p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                          isTextbook ? 'mct-badge-primary' : 'mct-badge-muted'
                        }`}
                      >
                        {isTextbook ? (
                          <>
                            <BookOpen className="w-3 h-3" />
                            {item.course_code ? `Textbook • ${item.course_code}` : 'Textbook'}
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3 h-3 mct-text-primary" />
                            Portal / Dept Verification
                          </>
                        )}
                      </span>

                      {item.deadline && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Clock className="w-3 h-3" />
                          Due {item.deadline}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                    {item.description && (
                      <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                    )}
                  </div>

                  <div className="sm:text-right shrink-0">
                    <div className="text-lg font-extrabold mct-text-primary font-mono">
                      {formatNaira(item.amount_ngn)}
                    </div>
                    <div className="text-[11px] text-slate-500">{item.bank_name}</div>
                  </div>
                </div>

                {/* Submission Status & Review Note */}
                {sub && (
                  <div
                    className={`rounded-xl p-3 text-xs space-y-1 ${
                      sub.status === 'approved'
                        ? 'mct-badge-primary'
                        : sub.status === 'rejected'
                        ? 'mct-badge-danger'
                        : 'mct-badge-muted'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 font-semibold">
                      <span>
                        {sub.status === 'approved' && 'Verified & Approved ✓'}
                        {sub.status === 'pending' && 'Pending Course Rep Verification'}
                        {sub.status === 'under_review' && 'Under Review (Confirming Bank Alert)'}
                        {sub.status === 'rejected' && 'Receipt Rejected — Please Resubmit'}
                      </span>
                      <span className="font-mono text-[11px] opacity-85 break-all">
                        Ref: {sub.transaction_ref}
                      </span>
                    </div>
                    {sub.review_note && (
                      <p className="text-[11px] opacity-95">
                        <strong>Course Rep Note:</strong> {sub.review_note}
                      </p>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  {sub ? (
                    <button
                      type="button"
                      disabled={previewLoadingId === sub.id}
                      onClick={() => void handleViewOwnReceipt(item, sub)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl mct-btn-tinted text-xs font-semibold"
                    >
                      {previewLoadingId === sub.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      View Uploaded Receipt
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Acct: {item.account_number} ({item.bank_name})
                    </span>
                  )}

                  {(!sub || sub.status === 'rejected' || sub.status === 'under_review') &&
                    item.is_active && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(item)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl mct-btn-primary text-xs font-semibold sm:ml-auto"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {sub ? 'Update Receipt' : 'View Bank & Upload Receipt'}
                      </button>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* BANK DETAILS & RECEIPT UPLOAD MODAL */}
      {activeItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 space-y-4 my-auto pb-6 sm:pb-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-mono uppercase mct-text-primary font-bold">
                  {activeItem.category === 'textbook'
                    ? activeItem.course_code || 'Course Textbook'
                    : 'Portal Verification'}
                </span>
                <h3 className="text-base font-bold text-white">{activeItem.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveItem(null)}
                className="p-1.5 rounded-lg mct-btn-ghost"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Official Bank Transfer Box */}
            <div className="rounded-xl mct-inset mct-border-primary p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 mct-text-primary" />
                  Amount to Transfer
                </span>
                <span className="text-base font-extrabold font-mono mct-text-primary">
                  {formatNaira(activeItem.amount_ngn)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2">
                <span className="text-slate-400">Bank Name</span>
                <span className="font-semibold text-white">{activeItem.bank_name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Account Number</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sm text-white">
                    {activeItem.account_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyAccount(activeItem.account_number)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded mct-btn-tinted text-[10px] font-semibold"
                  >
                    {copiedAcct ? (
                      <>
                        <Check className="w-3 h-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-400 shrink-0">Account Name</span>
                <span className="font-semibold text-white text-right break-words min-w-0">
                  {activeItem.account_name}
                </span>
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-xl mct-badge-danger text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl mct-badge-primary text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 mct-text-primary shrink-0 mt-0.5" />
                  <span>{formSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveItem(null)}
                  className="w-full py-2.5 rounded-xl mct-btn-primary text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReceipt} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">
                    Sender Account Name (on Receipt)
                  </label>
                  <input
                    type="text"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="e.g. Chukwuemeka John O."
                    className="w-full px-3.5 py-2.5 rounded-xl mct-input text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">
                    Transaction Reference / NIP Session ID
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                    placeholder="e.g. 0000132612291045..."
                    className="w-full px-3.5 py-2.5 rounded-xl mct-input text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">
                    Upload Bank Receipt (Screenshot or PDF)
                  </label>
                  <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl mct-inset border border-dashed border-white/15 hover:border-[var(--mct-primary)] cursor-pointer text-center transition">
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => void handleFileChange(e)}
                      className="hidden"
                    />
                    {compressing ? (
                      <div className="flex items-center gap-2 text-xs mct-text-primary">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Optimizing receipt for fast upload...
                      </div>
                    ) : preparedFile ? (
                      <div className="space-y-1.5">
                        {preparedFile.mimeType.startsWith('image/') ? (
                          <img
                            src={preparedFile.dataUrl}
                            alt="Receipt preview"
                            className="max-h-32 mx-auto rounded-lg border border-white/10 object-contain"
                          />
                        ) : (
                          <FileText className="w-7 h-7 mct-text-primary mx-auto" />
                        )}
                        <div className="text-xs font-medium mct-text-primary">
                          {preparedFile.fileName} (
                          {Math.max(1, Math.round(preparedFile.compressedBytes / 1024))} KB ready)
                        </div>
                        <div className="text-[11px] text-slate-500">Tap to choose another file</div>
                      </div>
                    ) : (
                      <>
                        <Upload className="w-5 h-5 mct-text-primary" />
                        <span className="text-xs text-slate-300 font-medium">
                          Tap to select transfer screenshot or PDF
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Auto-compressed to save mobile data
                        </span>
                      </>
                    )}
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting || compressing}
                  className="w-full py-3 rounded-xl mct-btn-primary font-semibold text-xs flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Uploading & Verifying Receipt...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Submit Receipt for Verification
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* PRIVATE RECEIPT VIEWER MODAL */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl mct-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white truncate">{previewReceipt.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="p-1.5 rounded-lg mct-btn-ghost"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[72vh] overflow-auto rounded-xl mct-inset p-2 flex items-center justify-center">
              {previewReceipt.mime === 'application/pdf' ? (
                <iframe
                  src={previewReceipt.dataUrl}
                  title="Receipt PDF"
                  className="w-full h-[65vh] rounded"
                />
              ) : (
                <img
                  src={previewReceipt.dataUrl}
                  alt="Uploaded Receipt"
                  className="max-w-full max-h-[66vh] object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
