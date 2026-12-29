import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CloudOff,
  CreditCard,
  FileText,
  History,
  Home,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getDeviceFingerprint } from '../lib/fingerprint';
import { captureCurrentPosition, evaluateGeofence } from '../lib/geo';
import { exportStudentAttendanceTranscriptPdf } from '../lib/pdf';
import { formatNaira } from '../lib/receipt';
import {
  enableStudentNotifications,
  isStudentNotificationsSetupDone,
  sendStudentNotification,
} from '../lib/sound';
import {
  completeApprovedPasswordChange,
  submitAttendanceCheckIn,
  submitProfileRequest,
  type AppState,
} from '../lib/api';
import type {
  ChangeRequestType,
  Lecture,
  OfflinePendingCheckIn,
  UserProfile,
} from '../types';
import { StudentPaymentsPanel } from './StudentPaymentsPanel';

interface StudentDashboardProps {
  user: UserProfile;
  state: AppState;
  isOnline: boolean;
  offlineQueue: OfflinePendingCheckIn[];
  onRefresh: () => Promise<void>;
  onQueueOffline: (item: OfflinePendingCheckIn) => void;
  onSyncOffline: () => void;
  onLogout: () => void;
}

type StudentTab = 'home' | 'lectures' | 'payments' | 'history' | 'account';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  state,
  isOnline,
  offlineQueue,
  onRefresh,
  onQueueOffline,
  onSyncOffline,
  onLogout,
}) => {
  const [tab, setTab] = useState<StudentTab>('home');
  const [searchQuery, setSearchQuery] = useState('');

  // Check-in modal state
  const [selectedLecture, setSelectedLecture] = useState<Lecture | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkInSuccess, setCheckInSuccess] = useState<string | null>(null);

  // Account change request state
  const [reqType, setReqType] = useState<ChangeRequestType>('email_change');
  const [reqValue, setReqValue] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqFeedback, setReqFeedback] = useState<string | null>(null);
  const [approvedNewPassword, setApprovedNewPassword] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState<string | null>(null);

  // Student live payment notifications (item name + amount)
  const seenKey = `mct_as_seen_payment_items_${user.id}`;
  const [notifyDone, setNotifyDone] = useState<boolean>(() => isStudentNotificationsSetupDone());
  const [seenPaymentIds, setSeenPaymentIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(seenKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [paymentToast, setPaymentToast] = useState<{ title: string; body: string } | null>(null);
  const alertedItemIdsRef = useRef<Set<string>>(new Set());
  const prevSubStatusRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!paymentToast) return;
    const t = window.setTimeout(() => setPaymentToast(null), 7000);
    return () => window.clearTimeout(t);
  }, [paymentToast]);

  const markPaymentItemsSeen = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      setSeenPaymentIds((prev) => {
        const merged = Array.from(new Set([...prev, ...ids]));
        try {
          localStorage.setItem(seenKey, JSON.stringify(merged));
        } catch {
          // Ignore storage quota errors
        }
        return merged;
      });
    },
    [seenKey]
  );

  const unseenPaymentItems = useMemo(() => {
    const submittedIds = new Set((state.paymentSubmissions || []).map((s) => s.item_id));
    const seenSet = new Set(seenPaymentIds);
    return (state.paymentItems || []).filter(
      (item) => item.is_active && !submittedIds.has(item.id) && !seenSet.has(item.id)
    );
  }, [state.paymentItems, state.paymentSubmissions, seenPaymentIds]);

  // Fire live sound + OS notification whenever a brand-new payment item is published
  useEffect(() => {
    const newlyArrived = unseenPaymentItems.filter((item) => !alertedItemIdsRef.current.has(item.id));
    if (newlyArrived.length === 0) return;

    for (const item of newlyArrived) {
      alertedItemIdsRef.current.add(item.id);
    }

    const latest = newlyArrived[0];
    const itemName = latest.course_code ? `[${latest.course_code}] ${latest.title}` : latest.title;
    const amountText = formatNaira(latest.amount_ngn);
    const notifTitle =
      newlyArrived.length > 1
        ? `MCT AS — ${newlyArrived.length} New Payments Available`
        : 'MCT AS — New Payment Available';
    const notifBody =
      newlyArrived.length > 1
        ? `${itemName} (${amountText}) and ${newlyArrived.length - 1} other item(s) ready in Payments.`
        : `${itemName} — Amount: ${amountText}. Tap Payments to view bank details & upload receipt.`;

    sendStudentNotification(notifTitle, notifBody, 'notify');
    setPaymentToast({ title: notifTitle, body: notifBody });
  }, [unseenPaymentItems]);

  // Also notify student when a submitted payment receipt gets approved or rejected
  useEffect(() => {
    const prevMap = prevSubStatusRef.current;
    const itemById = new Map((state.paymentItems || []).map((i) => [i.id, i]));

    for (const sub of state.paymentSubmissions || []) {
      const oldStatus = prevMap.get(sub.id);
      if (oldStatus && oldStatus !== sub.status) {
        const it = itemById.get(sub.item_id);
        const itemLabel = it ? it.title : 'Payment Item';
        const amountLabel = formatNaira(sub.amount_paid);
        if (sub.status === 'approved') {
          const t = 'MCT AS — Payment Verified ✓';
          const b = `${itemLabel} (${amountLabel}) has been approved!`;
          sendStudentNotification(t, b, 'success');
          setPaymentToast({ title: t, body: b });
        } else if (sub.status === 'rejected') {
          const t = 'MCT AS — Receipt Needs Re-upload';
          const b = `${itemLabel} (${amountLabel}): ${sub.review_note || 'Please upload a clearer receipt.'}`;
          sendStudentNotification(t, b, 'alert');
          setPaymentToast({ title: t, body: b });
        }
      }
      prevMap.set(sub.id, sub.status);
    }
  }, [state.paymentSubmissions, state.paymentItems]);

  const handleOpenPaymentsTab = () => {
    setTab('payments');
    setPaymentToast(null);
    if (unseenPaymentItems.length > 0) {
      markPaymentItemsSeen(unseenPaymentItems.map((i) => i.id));
    }
  };

  const handleEnableStudentAlerts = async () => {
    await enableStudentNotifications();
    setNotifyDone(true);
    setPaymentToast({
      title: 'Notifications Enabled',
      body: 'You will be alerted with item names and amounts whenever new payments or textbooks are posted.',
    });
  };

  const today = todayIso();
  const firstName = user.full_name.split(' ')[1] || user.full_name.split(' ')[0];

  const todayLectures = useMemo(
    () =>
      state.lectures
        .filter((l) => l.lecture_date === today)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [state.lectures, today]
  );

  const pastLectures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.lectures
      .filter((l) => l.lecture_date !== today)
      .filter(
        (l) =>
          !q ||
          l.course_code.toLowerCase().includes(q) ||
          l.course_title.toLowerCase().includes(q) ||
          l.lecture_date.includes(q)
      )
      .sort((a, b) => b.lecture_date.localeCompare(a.lecture_date));
  }, [state.lectures, today, searchQuery]);

  const myAttendance = useMemo(
    () =>
      state.attendance
        .filter((a) => a.student_id === user.id || (user.reg_no && a.reg_no === user.reg_no))
        .sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at)),
    [state.attendance, user.id, user.reg_no]
  );

  const myRequests = useMemo(
    () =>
      state.changeRequests
        .filter((r) => r.student_id === user.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [state.changeRequests, user.id]
  );

  const isCheckedIn = (lectureId: string) =>
    myAttendance.some((a) => a.lecture_id === lectureId);

  const isQueuedOffline = (lectureId: string) =>
    offlineQueue.some((q) => q.lecture_id === lectureId && q.student_id === user.id);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLecture) return;
    setCheckInError(null);
    setCheckInSuccess(null);

    if (!selectedLecture.is_active || !selectedLecture.session_token) {
      setCheckInError('Attendance window is currently CLOSED for this lecture.');
      return;
    }

    if (selectedLecture.session_pin && pinInput.trim() !== selectedLecture.session_pin) {
      setCheckInError('Incorrect 6-digit Class PIN. Check the PIN announced by your Course Rep.');
      return;
    }

    setCheckInBusy(true);
    try {
      const fp = await getDeviceFingerprint();
      if (user.device_fingerprint && user.device_fingerprint !== fp.hash) {
        setCheckInError('Device mismatch detected. You can only mark attendance on your bound phone.');
        return;
      }

      const fix = await captureCurrentPosition();
      const lat = fix.lat;
      const lng = fix.lng;
      const accuracy = fix.accuracy;
      const geo = evaluateGeofence(
        fix.lat,
        fix.lng,
        fix.accuracy,
        selectedLecture.gps_lat,
        selectedLecture.gps_lng,
        selectedLecture.geofence_radius_m
      );
      const distanceM = geo.distanceM;
      if (!geo.withinFence) {
        setCheckInError(
          `You are ${geo.distanceM}m away from ${selectedLecture.venue_name} (allowed radius: ${geo.effectiveRadiusM}m including GPS drift). Move inside the lecture hall and retry.`
        );
        return;
      }

      // If offline, cache check-in locally with cryptographic session token
      if (!isOnline) {
        const queued: OfflinePendingCheckIn = {
          id: `off-${Date.now()}`,
          lecture_id: selectedLecture.id,
          course_code: selectedLecture.course_code,
          course_title: selectedLecture.course_title,
          student_id: user.id,
          reg_no: user.reg_no || 'N/A',
          full_name: user.full_name,
          session_token_used: selectedLecture.session_token,
          session_pin_used: pinInput.trim(),
          device_fingerprint: fp.hash,
          gps_lat: lat,
          gps_lng: lng,
          gps_accuracy_m: accuracy,
          distance_m: distanceM,
          client_captured_at: new Date().toISOString(),
        };
        onQueueOffline(queued);
        setCheckInSuccess(
          'Network offline — your verified check-in has been cached securely and will auto-sync once your signal returns!'
        );
        setPinInput('');
        return;
      }

      const res = await submitAttendanceCheckIn({
        lecture_id: selectedLecture.id,
        pin: pinInput.trim(),
        session_token_used: selectedLecture.session_token,
        device_fingerprint: fp.hash,
        gps_lat: lat,
        gps_lng: lng,
        gps_accuracy_m: accuracy,
        distance_m: distanceM,
        client_captured_at: new Date().toISOString(),
        mode: 'online',
      });
      if (!res.ok) {
        setCheckInError(res.error || 'Check-in failed.');
        return;
      }
      await onRefresh();
      setCheckInSuccess(`Attendance confirmed for ${selectedLecture.course_code}!`);
      setPinInput('');
    } catch (err) {
      setCheckInError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setCheckInBusy(false);
    }
  };

  const hasApprovedPasswordChange = myRequests.some(
    (r) =>
      r.request_type === 'password_change' &&
      r.status === 'approved' &&
      r.review_note !== 'Password updated by student'
  );

  const handleSaveApprovedPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    const res = await completeApprovedPasswordChange(approvedNewPassword);
    if (!res.ok) {
      setPwdFeedback(res.error || 'Could not update password.');
      return;
    }
    setApprovedNewPassword('');
    await onRefresh();
    setPwdFeedback('Password updated successfully! Your registered device remains linked.');
  };

  const handleSubmitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqReason.trim()) return;
    const res = await submitProfileRequest({
      request_type: reqType,
      requested_value: reqValue.trim(),
      reason: reqReason.trim(),
    });
    if (!res.ok) {
      setReqFeedback(res.error || 'Unable to submit request.');
      return;
    }
    await onRefresh();
    setReqValue('');
    setReqReason('');
    setReqFeedback(
      'Request submitted to your Course Rep for approval. Your registered device remains linked.'
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                MCT AS
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                  isOnline
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                }`}
              >
                {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isOnline ? 'Online' : 'Offline Mode'}
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono">{user.reg_no}</p>
          </div>
          <div className="flex items-center gap-2">
            {!notifyDone && (
              <button
                type="button"
                onClick={() => void handleEnableStudentAlerts()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
              >
                <Bell className="w-3.5 h-3.5" />
                Enable Alerts
              </button>
            )}
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 space-y-5">
        {/* Live Student Payment Notification Banner (Item Name + Exact Amount) */}
        {unseenPaymentItems.length > 0 && tab !== 'payments' && (
          <div className="rounded-2xl bg-emerald-950/60 border border-emerald-500/40 p-4 space-y-3 animate-step-forward">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Bell className="w-4 h-4 animate-bounce" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    {unseenPaymentItems.length === 1
                      ? 'New Payment Available'
                      : `${unseenPaymentItems.length} New Payments Available`}
                  </div>
                  <div className="space-y-1">
                    {unseenPaymentItems.slice(0, 3).map((item) => (
                      <div key={item.id} className="text-xs text-white flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">
                          {item.course_code ? `[${item.course_code}] ` : ''}
                          {item.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/30 font-mono font-bold text-emerald-300">
                          {formatNaira(item.amount_ngn)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => markPaymentItemsSeen(unseenPaymentItems.map((i) => i.id))}
                className="p-1 rounded-lg text-slate-400 hover:text-white shrink-0"
                title="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleOpenPaymentsTab}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
              >
                View Details & Pay →
              </button>
            </div>
          </div>
        )}

        {/* Toast Alert for Live Updates */}
        {paymentToast && (
          <div className="fixed bottom-20 right-4 left-4 sm:left-auto sm:w-96 z-40 rounded-2xl bg-slate-900 border border-emerald-500/40 p-3.5 shadow-2xl flex items-start justify-between gap-2.5 animate-step-forward">
            <div className="flex items-start gap-2.5 text-xs">
              <Bell className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">{paymentToast.title}</div>
                <div className="text-slate-300 mt-0.5 leading-snug">{paymentToast.body}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPaymentToast(null)}
              className="text-slate-400 hover:text-white p-0.5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Offline Pending Sync Banner */}
        {offlineQueue.length > 0 && (
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
            <div className="flex items-center gap-2.5">
              <CloudOff className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>{offlineQueue.length}</strong> offline check-in(s) cached and waiting to
                sync.
              </span>
            </div>
            {isOnline && (
              <button
                onClick={onSyncOffline}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                Sync Now
              </button>
            )}
          </div>
        )}

        {/* HOME TAB */}
        {tab === 'home' && (
          <div className="space-y-5">
            {/* Greeting Hero */}
            <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/60 border border-slate-800 p-5 space-y-4">
              <div>
                <h1 className="text-2xl font-bold text-white">
                  {getGreeting()}, {firstName}
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  {new Date().toLocaleDateString('en-NG', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[11px] text-slate-400">Today's Classes</div>
                  <div className="text-xl font-bold text-white mt-0.5">{todayLectures.length}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[11px] text-slate-400">Active Now</div>
                  <div className="text-xl font-bold text-emerald-400 mt-0.5">
                    {todayLectures.filter((l) => l.is_active).length}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
                  <div className="text-[11px] text-slate-400">Total Attended</div>
                  <div className="text-xl font-bold text-sky-400 mt-0.5">{myAttendance.length}</div>
                </div>
              </div>
            </div>

            {/* Daily Lecture Timeline */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-400" />
                  Today's Lecture Timeline
                </h2>
                <button
                  onClick={() => setTab('lectures')}
                  className="text-xs text-emerald-400 hover:underline"
                >
                  View all →
                </button>
              </div>

              {todayLectures.length === 0 ? (
                <div className="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center text-sm text-slate-400">
                  No lectures scheduled for today yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {todayLectures.map((lec) => {
                    const checked = isCheckedIn(lec.id);
                    const queued = isQueuedOffline(lec.id);
                    return (
                      <div
                        key={lec.id}
                        className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-mono text-xs font-semibold">
                              {lec.course_code}
                            </span>
                            {lec.is_active ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold animate-pulse">
                                ● ATTENDANCE OPEN
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px]">
                                Window Closed
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-white">{lec.course_title}</h3>
                          <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {lec.start_time} – {lec.end_time}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {lec.venue_name}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {checked ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                              <CheckCircle2 className="w-4 h-4" />
                              Checked In
                            </span>
                          ) : queued ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
                              <CloudOff className="w-4 h-4" />
                              Queued Offline
                            </span>
                          ) : lec.is_active ? (
                            <button
                              onClick={() => {
                                setSelectedLecture(lec);
                                setCheckInError(null);
                                setCheckInSuccess(null);
                                setPinInput('');
                              }}
                              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                            >
                              Mark Attendance
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">Not open</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* LECTURES TAB */}
        {tab === 'lectures' && (
          <div className="space-y-5">
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-white">Active & Today's Lectures</h2>
              {todayLectures.map((lec) => {
                const checked = isCheckedIn(lec.id);
                return (
                  <div
                    key={lec.id}
                    className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-400">
                          {lec.course_code}
                        </span>
                        <span className="text-xs text-slate-400">
                          {lec.start_time} – {lec.end_time}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-white">{lec.course_title}</div>
                      <div className="text-xs text-slate-400">
                        {lec.lecturer_name} • {lec.venue_name}
                      </div>
                    </div>
                    {checked ? (
                      <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-medium">
                        Present
                      </span>
                    ) : lec.is_active ? (
                      <button
                        onClick={() => {
                          setSelectedLecture(lec);
                          setCheckInError(null);
                          setCheckInSuccess(null);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
                      >
                        Check In
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500 shrink-0">Closed</span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Search Older / Past Lectures */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <h2 className="text-sm font-semibold text-white">Search Past Lectures</h2>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by course code, title, or date (YYYY-MM-DD)..."
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              {pastLectures.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No past lectures found matching your search.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {pastLectures.map((lec) => (
                    <div
                      key={lec.id}
                      className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-mono text-slate-400">
                          {lec.lecture_date} • {lec.course_code}
                        </div>
                        <div className="text-sm font-medium text-white">{lec.course_title}</div>
                      </div>
                      {isCheckedIn(lec.id) ? (
                        <span className="text-xs text-emerald-400 font-medium">Attended</span>
                      ) : (
                        <span className="text-xs text-slate-500">Missed</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PAYMENTS & TEXTBOOKS TAB (Independent from attendance check-in) */}
        {tab === 'payments' && (
          <StudentPaymentsPanel
            user={user}
            items={state.paymentItems || []}
            submissions={state.paymentSubmissions || []}
            onRefresh={onRefresh}
          />
        )}

        {/* HISTORY TAB */}
        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-white">My Attendance History</h2>
              {myAttendance.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    exportStudentAttendanceTranscriptPdf(user, state.lectures, myAttendance)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Download Attendance PDF
                </button>
              )}
            </div>
            {myAttendance.length === 0 ? (
              <div className="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center text-sm text-slate-400">
                You haven't checked into any lectures yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {myAttendance.map((rec) => {
                  const lec = state.lectures.find((l) => l.id === rec.lecture_id);
                  return (
                    <div
                      key={rec.id}
                      className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-emerald-400">
                            {lec?.course_code || 'LECTURE'}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 capitalize">
                            {rec.mode.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-white">
                          {lec?.course_title || 'Recorded Session'}
                        </div>
                        <div className="text-xs text-slate-400">
                          {new Date(rec.checked_in_at).toLocaleString()}
                          {rec.distance_m != null ? ` • ${rec.distance_m}m from hall` : ''}
                        </div>
                      </div>
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ACCOUNT TAB */}
        {tab === 'account' && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Student Profile & Bound Device</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-500">Full Name</div>
                  <div className="text-white font-medium mt-0.5">{user.full_name}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-500">Registration Number</div>
                  <div className="text-emerald-400 font-mono font-medium mt-0.5">{user.reg_no}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-500">Verified Email</div>
                  <div className="text-white font-medium mt-0.5">{user.email}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                    Bound Physical Device
                  </div>
                  <div className="text-white font-medium mt-0.5">
                    {user.device_label || 'Registered Device'}
                  </div>
                </div>
              </div>
            </div>

            {/* Approved Password Change Banner */}
            {hasApprovedPasswordChange && (
              <form
                onSubmit={handleSaveApprovedPassword}
                className="rounded-2xl bg-emerald-950/40 border border-emerald-500/40 p-5 space-y-3"
              >
                <h3 className="text-sm font-bold text-emerald-300">
                  Password Change Approved — Set Your New Password
                </h3>
                <p className="text-xs text-slate-300">
                  Your Course Rep approved your request. Enter your new password below (your phone
                  remains linked).
                </p>
                {pwdFeedback && (
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-emerald-500/30 text-xs text-emerald-200">
                    {pwdFeedback}
                  </div>
                )}
                <input
                  type="password"
                  required
                  minLength={6}
                  value={approvedNewPassword}
                  onChange={(e) => setApprovedNewPassword(e.target.value)}
                  placeholder="Enter new password (min. 6 characters)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Save New Password
                </button>
              </form>
            )}

            {/* Credential Change Request Form */}
            <form
              onSubmit={handleSubmitChangeRequest}
              className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  Request Email or Password Change
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Submitted to your Course Rep for review. Updating your credentials{' '}
                  <strong className="text-slate-200">does not unlink</strong> your account from your
                  registered phone.
                </p>
              </div>

              {reqFeedback && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs">
                  {reqFeedback}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReqType('email_change')}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    reqType === 'email_change'
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  Change Email
                </button>
                <button
                  type="button"
                  onClick={() => setReqType('password_change')}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    reqType === 'password_change'
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  Reset Password
                </button>
              </div>

              {reqType === 'email_change' && (
                <input
                  type="email"
                  required
                  value={reqValue}
                  onChange={(e) => setReqValue(e.target.value)}
                  placeholder="New email address"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
              )}

              <textarea
                required
                rows={3}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="State your reason for this request (required)..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500"
              />

              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
              >
                <Send className="w-3.5 h-3.5" />
                Submit Request to Course Rep
              </button>
            </form>

            {/* Previous Requests */}
            {myRequests.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  My Submitted Requests
                </h3>
                {myRequests.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium text-white capitalize">
                        {r.request_type.replace('_', ' ')}
                      </div>
                      <div className="text-slate-400">{r.reason}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                        r.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : r.status === 'rejected'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Check-In Modal */}
      {selectedLecture && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs text-emerald-400 font-bold">
                  {selectedLecture.course_code}
                </span>
                <h3 className="text-base font-bold text-white">{selectedLecture.course_title}</h3>
                <p className="text-xs text-slate-400">{selectedLecture.venue_name}</p>
              </div>
              <button
                onClick={() => setSelectedLecture(null)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1"
              >
                Close
              </button>
            </div>

            {checkInError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{checkInError}</span>
              </div>
            )}

            {checkInSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{checkInSuccess}</span>
              </div>
            )}

            {!checkInSuccess && (
              <form onSubmit={handleCheckIn} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">
                    6-Digit Active Class PIN (from Course Rep)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit PIN"
                    className="w-full text-center tracking-[0.4em] font-mono text-xl py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={checkInBusy}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
                >
                  {checkInBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Verifying GPS & Device...
                    </>
                  ) : (
                    <>
                      <MapPin className="w-4 h-4" />
                      {isOnline ? 'Confirm Geofenced Check-In' : 'Cache Offline Check-In'}
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Bottom Mobile Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-md border-t border-slate-800">
        <div className="max-w-3xl mx-auto grid grid-cols-5">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'lectures', label: 'Lectures', icon: BookOpen },
              { id: 'payments', label: 'Payments', icon: CreditCard },
              { id: 'history', label: 'History', icon: History },
              { id: 'account', label: 'Account', icon: User },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                if (id === 'payments') handleOpenPaymentsTab();
                else setTab(id);
              }}
              className={`relative py-3 flex flex-col items-center gap-1 text-[11px] font-medium transition ${
                tab === id ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {id === 'payments' && unseenPaymentItems.length > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold flex items-center justify-center shadow">
                    {unseenPaymentItems.length}
                  </span>
                )}
              </div>
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};
