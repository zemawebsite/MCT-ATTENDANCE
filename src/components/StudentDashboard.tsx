import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calculator,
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
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getDeviceFingerprint } from '../lib/fingerprint';
import {
  capturePrecisionPosition,
  evaluateGeofence,
  formatDistance,
  gpsQualityLabel,
  type GeoFix,
} from '../lib/geo';
import { exportStudentAttendanceTranscriptPdf } from '../lib/pdf';
import { formatNaira } from '../lib/receipt';
import {
  enableStudentNotifications,
  isStudentNotificationsSetupDone,
  sendStudentNotification,
} from '../lib/sound';
import { subscribeDeviceToWebPush } from '../lib/push';
import {
  completeApprovedPasswordChange,
  fetchLiveLectureGeofence,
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
import { usePortalTheme } from '../lib/theme';
import { LiquidCapsuleNav } from './LiquidCapsuleNav';
import { LiquidThemeToggle } from './LiquidThemeToggle';

const NotificationsPanel = lazy(() =>
  import('./NotificationsPanel').then((m) => ({ default: m.NotificationsPanel }))
);
const StudentAnalyticsPanel = lazy(() =>
  import('./StudentAnalyticsPanel').then((m) => ({ default: m.StudentAnalyticsPanel }))
);
const StudentPaymentsPanel = lazy(() =>
  import('./StudentPaymentsPanel').then((m) => ({ default: m.StudentPaymentsPanel }))
);

interface StudentDashboardProps {
  user: UserProfile;
  state: AppState;
  isOnline: boolean;
  offlineQueue: OfflinePendingCheckIn[];
  syncingQueue?: boolean;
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

function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function isSameLocalDay(isoTimestamp: string | null | undefined, targetDay: string): boolean {
  if (!isoTimestamp) return false;
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) return false;
  return todayIso(new Date(parsed)) === targetDay;
}

function msUntilNextMidnight(): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  state,
  isOnline,
  offlineQueue,
  syncingQueue = false,
  onRefresh,
  onQueueOffline,
  onSyncOffline,
  onLogout,
}) => {
  const STUDENT_TAB_KEY = `mct_student_tab_${user.id}`;
  const STUDENT_HISTORY_SUBTAB_KEY = `mct_student_history_subtab_${user.id}`;
  const VALID_STUDENT_TABS: StudentTab[] = ['home', 'lectures', 'payments', 'history', 'account'];
  const VALID_HISTORY_SUBTABS: Array<'records' | 'score' | 'notifications'> = [
    'records',
    'score',
    'notifications',
  ];

  const [tab, setTab] = useState<StudentTab>(() => {
    try {
      const saved = localStorage.getItem(STUDENT_TAB_KEY) as StudentTab | null;
      if (saved && VALID_STUDENT_TABS.includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'home';
  });
  const [historySubTab, setHistorySubTab] = useState<'records' | 'score' | 'notifications'>(() => {
    try {
      const saved = localStorage.getItem(STUDENT_HISTORY_SUBTAB_KEY) as
        | 'records'
        | 'score'
        | 'notifications'
        | null;
      if (saved && VALID_HISTORY_SUBTABS.includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'records';
  });

  // Persist active tab & History sub-tab so refreshing returns straight to where the student was
  useEffect(() => {
    try {
      localStorage.setItem(STUDENT_TAB_KEY, tab);
    } catch {
      // Ignore storage errors
    }
  }, [STUDENT_TAB_KEY, tab]);

  useEffect(() => {
    try {
      localStorage.setItem(STUDENT_HISTORY_SUBTAB_KEY, historySubTab);
    } catch {
      // Ignore storage errors
    }
  }, [STUDENT_HISTORY_SUBTAB_KEY, historySubTab]);
  const [today, setToday] = useState<string>(() => todayIso());
  const { theme: portalTheme, changeTheme } = usePortalTheme('student');

  // Auto-reset today's lecture list right at 12:00 AM midnight (and on tab wake)
  useEffect(() => {
    let timerId: number;
    const scheduleNextReset = () => {
      timerId = window.setTimeout(() => {
        setToday(todayIso());
        scheduleNextReset();
      }, msUntilNextMidnight());
    };
    const syncDay = () => {
      const current = todayIso();
      setToday((prev) => (prev === current ? prev : current));
    };
    scheduleNextReset();
    document.addEventListener('visibilitychange', syncDay);
    window.addEventListener('focus', syncDay);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', syncDay);
      window.removeEventListener('focus', syncDay);
    };
  }, []);

  // Check-in modal state + live pre-warmed GPS radar
  const [selectedLecture, setSelectedLecture] = useState<Lecture | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkInSuccess, setCheckInSuccess] = useState<string | null>(null);
  const [gpsSampling, setGpsSampling] = useState(false);
  const [liveGeoFix, setLiveGeoFix] = useState<GeoFix | null>(null);
  const [gpsRadarError, setGpsRadarError] = useState<string | null>(null);
  const [liveRemoteGeo, setLiveRemoteGeo] = useState<{
    id: string;
    gps_lat: number;
    gps_lng: number;
    geofence_radius_m: number;
    venue_name: string;
    is_active: boolean;
  } | null>(null);
  const gpsAbortRef = useRef<AbortController | null>(null);

  // Poll the exact live server geofence every 2.5s while the check-in modal is open (ZERO refresh!)
  useEffect(() => {
    if (!selectedLecture || checkInSuccess) {
      setLiveRemoteGeo(null);
      return;
    }
    let cancelled = false;
    const pull = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const res = await fetchLiveLectureGeofence('student', selectedLecture.id);
      if (!cancelled && res.ok && res.geofence) {
        setLiveRemoteGeo(res.geofence);
      }
    };
    void pull();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void pull();
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [selectedLecture?.id, checkInSuccess]);

  // Always reflect live edits to lecture GPS/radius instantaneously (2.5s endpoint > 3.5s state > snapshot)
  const activeModalLecture = useMemo(() => {
    if (!selectedLecture) return null;
    const fromState = state.lectures.find((l) => l.id === selectedLecture.id) || selectedLecture;
    if (liveRemoteGeo && liveRemoteGeo.id === fromState.id) {
      return {
        ...fromState,
        gps_lat: liveRemoteGeo.gps_lat,
        gps_lng: liveRemoteGeo.gps_lng,
        geofence_radius_m: liveRemoteGeo.geofence_radius_m,
        venue_name: liveRemoteGeo.venue_name,
        is_active: liveRemoteGeo.is_active,
      };
    }
    return fromState;
  }, [selectedLecture, state.lectures, liveRemoteGeo]);

  const startLiveGpsLock = useCallback(async (forceFresh = false) => {
    gpsAbortRef.current?.abort();
    const ctrl = new AbortController();
    gpsAbortRef.current = ctrl;
    setGpsSampling(true);
    setGpsRadarError(null);
    if (forceFresh) setLiveGeoFix(null);

    try {
      const fix = await capturePrecisionPosition({
        maxWaitMs: 15000,
        targetAccuracyM: 20,
        minSamples: 2,
        signal: ctrl.signal,
        onProgress: (best) => {
          setLiveGeoFix(best);
        },
      });
      setLiveGeoFix(fix);
      return fix;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return null;
      const msg = err instanceof Error ? err.message : 'Unable to lock GPS signal.';
      setGpsRadarError(msg);
      return null;
    } finally {
      if (gpsAbortRef.current === ctrl) {
        setGpsSampling(false);
      }
    }
  }, []);

  // Pre-warm precision GPS as soon as the check-in modal opens (while student enters PIN)
  useEffect(() => {
    if (!selectedLecture || checkInSuccess) {
      gpsAbortRef.current?.abort();
      setGpsSampling(false);
      return;
    }
    void startLiveGpsLock(true);
    return () => {
      gpsAbortRef.current?.abort();
    };
  }, [selectedLecture?.id, checkInSuccess, startLiveGpsLock]);

  const liveGeofenceEval = useMemo(() => {
    if (!activeModalLecture || !liveGeoFix) return null;
    return evaluateGeofence(
      liveGeoFix.lat,
      liveGeoFix.lng,
      liveGeoFix.accuracy,
      activeModalLecture.gps_lat,
      activeModalLecture.gps_lng,
      activeModalLecture.geofence_radius_m
    );
  }, [activeModalLecture, liveGeoFix]);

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
    const pushRes = await subscribeDeviceToWebPush('student');
    setNotifyDone(true);
    setPaymentToast({
      title: pushRes.ok ? 'Lock-Screen Alerts Active' : 'In-App Alerts Enabled',
      body: pushRes.ok
        ? 'You will receive pop-up notifications with the MCT tick icon even when your phone is locked.'
        : pushRes.error || 'Alerts are enabled while the app is open.',
    });
  };

  // Auto-sync Web Push subscription silently if student already granted notification permission
  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      void subscribeDeviceToWebPush('student');
    }
  }, []);

  const firstName = user.full_name.split(' ')[1] || user.full_name.split(' ')[0];

  // Show only today's scheduled classes (plus any class newly opened today); clears automatically at 12:00 AM
  const todayLectures = useMemo(
    () =>
      state.lectures
        .filter(
          (l) =>
            l.lecture_date === today ||
            (l.is_active && isSameLocalDay(l.opened_at, today))
        )
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [state.lectures, today]
  );

  // Close check-in modal automatically if a previous day's class clears out at midnight
  useEffect(() => {
    if (!selectedLecture) return;
    const stillVisibleToday = todayLectures.some((l) => l.id === selectedLecture.id);
    if (!stillVisibleToday && !checkInSuccess) {
      setSelectedLecture(null);
      setPinInput('');
    }
  }, [todayLectures, selectedLecture, checkInSuccess]);

  const unreadNotifCount =
    state.unreadNotificationsCount ??
    (state.notifications || []).filter((n) => !n.is_read).length;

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
    const targetLecture = activeModalLecture;
    if (!targetLecture) return;
    setCheckInError(null);
    setCheckInSuccess(null);

    if (!targetLecture.is_active || !targetLecture.session_token) {
      setCheckInError('Attendance window is currently CLOSED for this lecture.');
      return;
    }

    if (targetLecture.session_pin && pinInput.trim() !== targetLecture.session_pin) {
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

      // Reuse already-locked fresh GPS fix if it is sharp (<45s old & inside zone), else capture fresh
      const cachedAgeMs = liveGeoFix ? Date.now() - liveGeoFix.timestamp : Infinity;
      const canReuse =
        liveGeoFix &&
        cachedAgeMs < 45000 &&
        evaluateGeofence(
          liveGeoFix.lat,
          liveGeoFix.lng,
          liveGeoFix.accuracy,
          targetLecture.gps_lat,
          targetLecture.gps_lng,
          targetLecture.geofence_radius_m
        ).withinFence;

      const fix = canReuse
        ? liveGeoFix
        : await capturePrecisionPosition({
            maxWaitMs: 15000,
            targetAccuracyM: 20,
            minSamples: 2,
            onProgress: (best) => setLiveGeoFix(best),
          });
      setLiveGeoFix(fix);

      const lat = fix.lat;
      const lng = fix.lng;
      const accuracy = fix.accuracy;
      const geo = evaluateGeofence(
        fix.lat,
        fix.lng,
        fix.accuracy,
        targetLecture.gps_lat,
        targetLecture.gps_lng,
        targetLecture.geofence_radius_m
      );
      const distanceM = geo.distanceM;
      if (!geo.withinFence) {
        setCheckInError(geo.diagnostic);
        return;
      }

      // If offline, cache check-in locally with cryptographic session token
      const queueLocalCheckIn = (reason: 'offline' | 'server_busy', errMsg?: string) => {
        const queued: OfflinePendingCheckIn = {
          id: `off-${Date.now()}`,
          lecture_id: targetLecture.id,
          course_code: targetLecture.course_code,
          course_title: targetLecture.course_title,
          student_id: user.id,
          reg_no: user.reg_no || 'N/A',
          full_name: user.full_name,
          session_token_used: targetLecture.session_token!,
          session_pin_used: pinInput.trim(),
          device_fingerprint: fp.hash,
          gps_lat: lat,
          gps_lng: lng,
          gps_accuracy_m: accuracy,
          distance_m: distanceM,
          client_captured_at: new Date().toISOString(),
          queued_reason: reason,
          retry_count: 0,
          next_retry_at:
            reason === 'server_busy'
              ? Date.now() + 2000 + Math.floor(Math.random() * 2500)
              : undefined,
          last_error: errMsg,
        };
        onQueueOffline(queued);
        setCheckInSuccess(
          reason === 'server_busy'
            ? `Saved safely on your phone for ${targetLecture.course_code} — high traffic detected. Sending automatically in a few seconds!`
            : `Network offline — your verified check-in for ${targetLecture.course_code} is saved safely and will auto-send once signal returns!`
        );
        setPinInput('');
      };

      if (!isOnline) {
        queueLocalCheckIn('offline');
        return;
      }

      const res = await submitAttendanceCheckIn({
        lecture_id: targetLecture.id,
        pin: pinInput.trim(),
        session_token_used: targetLecture.session_token,
        device_fingerprint: fp.hash,
        gps_lat: lat,
        gps_lng: lng,
        gps_accuracy_m: accuracy,
        distance_m: distanceM,
        client_captured_at: new Date().toISOString(),
        mode: 'online',
      });
      if (!res.ok) {
        // Fallback ONLY triggers on transient breaks (429 / 5xx / timeout / network drop)
        if (res.retryable) {
          queueLocalCheckIn('server_busy', res.error);
          return;
        }
        setCheckInError(res.error || 'Check-in failed.');
        return;
      }
      await onRefresh();
      setCheckInSuccess(`Attendance confirmed for ${targetLecture.course_code}!`);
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
    <div className="min-h-screen overflow-x-hidden mct-canvas text-slate-100 pb-32">
      {/* Top Header */}
      <header className="sticky top-0 z-20 mct-header px-3.5 sm:px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold uppercase tracking-wider mct-text-primary">
                MCT AS
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                  isOnline ? 'mct-badge-primary' : 'mct-badge-muted'
                }`}
              >
                {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
              {user.reg_no}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!notifyDone && (
              <button
                type="button"
                onClick={() => void handleEnableStudentAlerts()}
                aria-label="Enable Alerts"
                title="Enable Alerts"
                className="w-9 h-9 inline-flex items-center justify-center rounded-full mct-btn-primary shrink-0"
              >
                <Bell className="w-4 h-4" />
              </button>
            )}
            <LiquidThemeToggle
              theme={portalTheme}
              onToggle={changeTheme}
              size="sm"
            />
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign Out"
              title="Sign Out"
              className="w-9 h-9 inline-flex items-center justify-center rounded-full mct-btn-ghost shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 space-y-5">
        {/* Live Student Payment Notification Banner (Item Name + Exact Amount) */}
        {unseenPaymentItems.length > 0 && tab !== 'payments' && (
          <div className="rounded-2xl mct-surface-hero p-4 space-y-3 animate-step-forward">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl mct-badge-primary flex items-center justify-center shrink-0 mt-0.5">
                  <Bell className="w-4 h-4 animate-bounce" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-bold uppercase tracking-wider mct-text-primary">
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
                        <span className="px-2 py-0.5 rounded-md mct-badge-primary font-mono font-bold">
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
                className="px-3.5 py-1.5 rounded-xl mct-btn-primary text-xs font-semibold"
              >
                View Details & Pay →
              </button>
            </div>
          </div>
        )}

        {/* Toast Alert for Live Updates */}
        {paymentToast && (
          <div className="fixed bottom-24 right-4 left-4 sm:left-auto sm:w-96 z-40 rounded-2xl mct-surface mct-border-primary p-3.5 shadow-2xl flex items-start justify-between gap-2.5 animate-step-forward">
            <div className="flex items-start gap-2.5 text-xs">
              <Bell className="w-4 h-4 mct-text-primary shrink-0 mt-0.5" />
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

        {/* Fallback Hold & Auto-Send Banner (Offline OR High-Traffic Server Break) */}
        {offlineQueue.length > 0 && (
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl mct-surface mct-border-primary text-slate-200 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {syncingQueue ? (
                <Loader2 className="w-4 h-4 mct-text-primary shrink-0 animate-spin" />
              ) : (
                <CloudOff className="w-4 h-4 mct-text-primary shrink-0" />
              )}
              <span className="leading-snug">
                <strong>{offlineQueue.length}</strong> check-in
                {offlineQueue.length === 1 ? '' : 's'} saved safely on your phone —{' '}
                {syncingQueue
                  ? 'sending automatically now...'
                  : offlineQueue.some((q) => q.queued_reason === 'server_busy')
                  ? 'high traffic fallback active, retrying automatically.'
                  : 'will auto-send once your signal returns.'}
              </span>
            </div>
            {isOnline && (
              <button
                type="button"
                disabled={syncingQueue}
                onClick={onSyncOffline}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg mct-btn-primary font-semibold text-xs shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${syncingQueue ? 'animate-spin' : ''}`} />
                {syncingQueue ? 'Sending...' : 'Send Now'}
              </button>
            )}
          </div>
        )}

        {/* HOME TAB */}
        {tab === 'home' && (
          <div className="space-y-5">
            {/* Greeting Hero */}
            <div className="rounded-2xl mct-surface-hero p-4 sm:p-5 space-y-3.5">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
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
              <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                <div className="rounded-xl mct-inset p-2.5 sm:p-3 min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
                    <span className="sm:hidden">Today</span>
                    <span className="hidden sm:inline">Today's Classes</span>
                  </div>
                  <div className="text-lg sm:text-xl font-bold text-white mt-0.5">{todayLectures.length}</div>
                </div>
                <div className="rounded-xl mct-inset p-2.5 sm:p-3 min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
                    <span className="sm:hidden">Active</span>
                    <span className="hidden sm:inline">Active Now</span>
                  </div>
                  <div className="text-lg sm:text-xl font-bold mct-text-primary mt-0.5">
                    {todayLectures.filter((l) => l.is_active).length}
                  </div>
                </div>
                <div className="rounded-xl mct-inset p-2.5 sm:p-3 min-w-0">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">
                    <span className="sm:hidden">Attended</span>
                    <span className="hidden sm:inline">Total Attended</span>
                  </div>
                  <div className="text-lg sm:text-xl font-bold text-white mt-0.5">{myAttendance.length}</div>
                </div>
              </div>
            </div>

            {/* Daily Lecture Timeline */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2 flex-wrap">
                  <Calendar className="w-4 h-4 mct-text-primary shrink-0" />
                  <span>Today's Lecture Timeline</span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full mct-badge-muted">
                    Resets 12:00 AM
                  </span>
                </h2>
                <button
                  onClick={() => setTab('lectures')}
                  className="text-xs mct-text-primary hover:underline cursor-pointer shrink-0"
                >
                  View all →
                </button>
              </div>

              {todayLectures.length === 0 ? (
                <div className="rounded-2xl mct-surface p-8 text-center text-sm text-slate-400">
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
                        className="rounded-2xl mct-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md mct-badge-primary font-mono text-xs font-semibold">
                              {lec.course_code}
                            </span>
                            {lec.is_active ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full mct-badge-primary text-[10px] font-bold animate-pulse">
                                ● ATTENDANCE OPEN
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full mct-badge-muted text-[10px]">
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
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-badge-primary text-xs font-semibold">
                              <CheckCircle2 className="w-4 h-4" />
                              Checked In
                            </span>
                          ) : queued ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-badge-muted text-xs font-semibold">
                              <CloudOff className="w-4 h-4 mct-text-primary" />
                              Saved • Auto-Sync
                            </span>
                          ) : lec.is_active ? (
                            <button
                              onClick={() => {
                                setSelectedLecture(lec);
                                setCheckInError(null);
                                setCheckInSuccess(null);
                                setPinInput('');
                              }}
                              className="w-full sm:w-auto px-4 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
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
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                Today's Lectures
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full mct-badge-muted">
                  Resets 12:00 AM
                </span>
              </h2>
              <span className="text-[11px] text-slate-400">
                {todayLectures.length} {todayLectures.length === 1 ? 'class' : 'classes'} today
              </span>
            </div>

            {todayLectures.length === 0 ? (
              <div className="rounded-2xl mct-surface py-10 px-4 text-center space-y-2">
                <div className="w-10 h-10 rounded-2xl mct-badge-primary mx-auto flex items-center justify-center">
                  <Calendar className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-white">No classes scheduled for today</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Previous days&apos; courses clear automatically at 12:00 AM midnight. Your checked-in
                  attendance records stay saved safely in <strong>History</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('history')}
                  className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
                >
                  <History className="w-3.5 h-3.5" />
                  View Attendance History
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {todayLectures.map((lec) => {
                  const checked = isCheckedIn(lec.id);
                  const queued = isQueuedOffline(lec.id);
                  return (
                    <div
                      key={lec.id}
                      className="rounded-2xl mct-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold mct-text-primary">
                            {lec.course_code}
                          </span>
                          <span className="text-xs text-slate-400">
                            {lec.start_time} – {lec.end_time}
                          </span>
                          {lec.is_active && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full mct-badge-primary text-[10px] font-bold animate-pulse">
                              ● OPEN
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-medium text-white break-words">
                          {lec.course_title}
                        </div>
                        <div className="text-xs text-slate-400 break-words">
                          {lec.lecturer_name} • {lec.venue_name}
                        </div>
                      </div>
                      {checked ? (
                        <span className="self-start sm:self-center px-3 py-1.5 rounded-lg mct-badge-primary text-xs font-medium shrink-0">
                          Present
                        </span>
                      ) : queued ? (
                        <span className="self-start sm:self-center inline-flex items-center gap-1 px-3 py-1.5 rounded-lg mct-badge-muted text-xs font-medium shrink-0">
                          <CloudOff className="w-3.5 h-3.5 mct-text-primary" />
                          Queued Offline
                        </span>
                      ) : lec.is_active ? (
                        <button
                          onClick={() => {
                            setSelectedLecture(lec);
                            setCheckInError(null);
                            setCheckInSuccess(null);
                          }}
                          className="w-full sm:w-auto px-3.5 py-2.5 sm:py-2 rounded-xl mct-btn-primary text-xs font-semibold shrink-0"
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
            )}

            {todayLectures.length > 0 && (
              <div className="rounded-xl mct-inset p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  Courses automatically disappear at <strong className="text-slate-200">12:00 AM</strong> each day. Past check-ins remain in History.
                </span>
                <button
                  type="button"
                  onClick={() => setTab('history')}
                  className="mct-text-primary font-semibold hover:underline self-start sm:self-center shrink-0 cursor-pointer"
                >
                  Open History →
                </button>
              </div>
            )}
          </div>
        )}

        {/* PAYMENTS & TEXTBOOKS TAB (Independent from attendance check-in) */}
        {tab === 'payments' && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Payments...</div>}>
            <StudentPaymentsPanel
              user={user}
              items={state.paymentItems || []}
              submissions={state.paymentSubmissions || []}
              onRefresh={onRefresh}
            />
          </Suspense>
        )}

        {/* HISTORY TAB (with sub-tabs: Records | Calculate My Attendance Score) */}
        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <h2 className="text-base font-semibold text-white">Attendance History &amp; Score</h2>

              {/* Segmented Sub-Tab Switch inside History (keeps floating capsule at 5 icons!) */}
              <div className="grid grid-cols-3 sm:inline-flex rounded-xl p-1 mct-surface gap-1">
                <button
                  type="button"
                  onClick={() => setHistorySubTab('records')}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg text-[11px] font-semibold ${
                    historySubTab === 'records' ? 'mct-btn-primary' : 'text-slate-400 hover:text-white cursor-pointer'
                  }`}
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Records</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistorySubTab('score')}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg text-[11px] font-semibold ${
                    historySubTab === 'score' ? 'mct-btn-primary' : 'text-slate-400 hover:text-white cursor-pointer'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Score</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistorySubTab('notifications')}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg text-[11px] font-semibold ${
                    historySubTab === 'notifications' ? 'mct-btn-primary' : 'text-slate-400 hover:text-white cursor-pointer'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {unreadNotifCount > 0 ? `Alerts (${unreadNotifCount})` : 'Alerts'}
                  </span>
                </button>
              </div>
            </div>

            {historySubTab === 'notifications' ? (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-xs text-slate-400">
                    Loading notifications...
                  </div>
                }
              >
                <NotificationsPanel
                  portal="student"
                  notifications={state.notifications || []}
                  unreadCount={unreadNotifCount}
                  onRefresh={onRefresh}
                />
              </Suspense>
            ) : historySubTab === 'score' ? (
              <Suspense
                fallback={
                  <div className="py-12 text-center text-xs text-slate-400">
                    Calculating attendance analytics...
                  </div>
                }
              >
                <StudentAnalyticsPanel
                  user={user}
                  lectures={state.lectures}
                  myAttendance={myAttendance}
                />
              </Suspense>
            ) : (
              <div className="space-y-3">
                {myAttendance.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        exportStudentAttendanceTranscriptPdf(user, state.lectures, myAttendance)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Download Attendance PDF
                    </button>
                  </div>
                )}
                {myAttendance.length === 0 ? (
                  <div className="rounded-2xl mct-surface p-8 text-center text-sm text-slate-400">
                    You haven't checked into any lectures yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {myAttendance.map((rec) => {
                      const lec = state.lectures.find((l) => l.id === rec.lecture_id);
                      return (
                        <div
                          key={rec.id}
                          className="rounded-xl mct-surface p-4 flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold mct-text-primary">
                                {lec?.course_code || 'LECTURE'}
                              </span>
                              <span className="text-[11px] px-2 py-0.5 rounded mct-badge-muted capitalize">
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
                          <CheckCircle2 className="w-5 h-5 mct-text-primary shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ACCOUNT TAB */}
        {tab === 'account' && (
          <div className="space-y-5">
            <div className="rounded-2xl mct-surface p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Student Profile & Bound Device</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl mct-inset">
                  <div className="text-slate-500">Full Name</div>
                  <div className="text-white font-medium mt-0.5">{user.full_name}</div>
                </div>
                <div className="p-3 rounded-xl mct-inset">
                  <div className="text-slate-500">Registration Number</div>
                  <div className="mct-text-primary font-mono font-medium mt-0.5">{user.reg_no}</div>
                </div>
                <div className="p-3 rounded-xl mct-inset">
                  <div className="text-slate-500">Verified Email</div>
                  <div className="text-white font-medium mt-0.5">{user.email}</div>
                </div>
                <div className="p-3 rounded-xl mct-inset">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 mct-text-primary" />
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
                className="rounded-2xl mct-surface-hero p-5 space-y-3"
              >
                <h3 className="text-sm font-bold mct-text-primary">
                  Password Change Approved — Set Your New Password
                </h3>
                <p className="text-xs text-slate-300">
                  Your Course Rep approved your request. Enter your new password below (your phone
                  remains linked).
                </p>
                {pwdFeedback && (
                  <div className="p-2.5 rounded-xl mct-inset mct-border-primary text-xs mct-text-primary-soft">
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
                  className="w-full px-3.5 py-2.5 rounded-xl mct-input text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
                >
                  Save New Password
                </button>
              </form>
            )}

            {/* Credential Change Request Form */}
            <form
              onSubmit={handleSubmitChangeRequest}
              className="rounded-2xl mct-surface p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 mct-text-primary" />
                  Request Email or Password Change
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Submitted to your Course Rep for review. Updating your credentials{' '}
                  <strong className="text-slate-200">does not unlink</strong> your account from your
                  registered phone.
                </p>
              </div>

              {reqFeedback && (
                <div className="p-3 rounded-xl mct-badge-primary text-xs">
                  {reqFeedback}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReqType('email_change')}
                  className={`py-2 rounded-xl text-xs font-semibold transition ${
                    reqType === 'email_change' ? 'mct-btn-tinted' : 'mct-btn-ghost'
                  }`}
                >
                  Change Email
                </button>
                <button
                  type="button"
                  onClick={() => setReqType('password_change')}
                  className={`py-2 rounded-xl text-xs font-semibold transition ${
                    reqType === 'password_change' ? 'mct-btn-tinted' : 'mct-btn-ghost'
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
                  className="w-full px-3.5 py-2.5 rounded-xl mct-input text-sm"
                />
              )}

              <textarea
                required
                rows={3}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="State your reason for this request (required)..."
                className="w-full px-3.5 py-2.5 rounded-xl mct-input text-sm"
              />

              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mct-btn-primary text-xs font-semibold"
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
                    className="rounded-xl mct-surface p-3.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium text-white capitalize">
                        {r.request_type.replace('_', ' ')}
                      </div>
                      <div className="text-slate-400">{r.reason}</div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                        r.status === 'approved'
                          ? 'mct-badge-primary'
                          : r.status === 'rejected'
                          ? 'mct-badge-danger'
                          : 'mct-badge-muted'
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

      {/* Check-In Modal with Live Precision GPS Radar */}
      {activeModalLecture && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 pb-6 sm:pb-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs mct-text-primary font-bold">
                  {activeModalLecture.course_code}
                </span>
                <h3 className="text-base font-bold text-white break-words">
                  {activeModalLecture.course_title}
                </h3>
                <p className="text-xs text-slate-400">
                  {activeModalLecture.venue_name} • {formatDistance(activeModalLecture.geofence_radius_m)} zone
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLecture(null)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 shrink-0 cursor-pointer"
              >
                Close
              </button>
            </div>

            {/* Live GPS Radar Status Card */}
            {!checkInSuccess && (
              <div
                className={`rounded-2xl p-3 border text-xs space-y-2 ${
                  liveGeofenceEval && !liveGeofenceEval.withinFence && !gpsSampling
                    ? 'bg-rose-950/25 border-rose-500/35'
                    : liveGeofenceEval?.withinFence
                    ? 'mct-bg-primary-soft mct-border-primary'
                    : 'mct-inset'
                }`}
              >
                <div className="flex items-center gap-3">
                  {/* Mini Radar Ring SVG */}
                  <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.18"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r="17"
                      fill="var(--mct-primary-soft)"
                      stroke="var(--mct-primary)"
                      strokeWidth="1.5"
                    />
                    <circle cx="32" cy="32" r="2.8" fill="var(--mct-primary)" />
                    {liveGeofenceEval && (
                      <circle
                        cx={
                          32 +
                          Math.min(24, Math.round(liveGeofenceEval.ratio * 17))
                        }
                        cy="32"
                        r="4"
                        fill={
                          liveGeofenceEval.withinFence
                            ? 'var(--mct-primary-text)'
                            : '#f43f5e'
                        }
                      />
                    )}
                  </svg>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-bold flex items-center gap-1.5 ${
                          liveGeofenceEval && !liveGeofenceEval.withinFence && !gpsSampling
                            ? 'text-rose-400'
                            : 'text-white'
                        }`}
                      >
                        {gpsSampling ? (
                          <Radio className="w-3.5 h-3.5 mct-text-primary animate-pulse shrink-0" />
                        ) : liveGeofenceEval?.withinFence ? (
                          <CheckCircle2 className="w-3.5 h-3.5 mct-text-primary shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        )}
                        {gpsSampling
                          ? 'Locking GPS...'
                          : liveGeofenceEval?.withinFence
                          ? 'Inside Venue Zone'
                          : liveGeofenceEval
                          ? 'Outside Venue Zone'
                          : gpsRadarError
                          ? 'GPS Error'
                          : 'Waiting for GPS'}
                      </span>

                      <button
                        type="button"
                        disabled={gpsSampling}
                        onClick={() => void startLiveGpsLock(true)}
                        className="inline-flex items-center gap-1 text-[10.5px] font-semibold mct-text-primary hover:underline shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${gpsSampling ? 'animate-spin' : ''}`} />
                        Retry GPS
                      </button>
                    </div>

                    {liveGeofenceEval ? (
                      <div className="text-[11px] text-slate-300 leading-snug">
                        Distance: <strong>{formatDistance(liveGeofenceEval.distanceM)}</strong> •
                        Allowed: <strong>{formatDistance(liveGeofenceEval.effectiveRadiusM)}</strong>{' '}
                        <span className="text-slate-400">
                          ({liveGeofenceEval.radiusM}m + {liveGeofenceEval.indoorGraceM}m drift)
                        </span>
                      </div>
                    ) : gpsRadarError ? (
                      <div className="text-[11px] text-rose-400 leading-snug">{gpsRadarError}</div>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        Enter your PIN while your phone locks onto satellites.
                      </div>
                    )}

                    {liveGeoFix && (
                      <div className="text-[10px] text-slate-400">
                        {gpsQualityLabel(liveGeoFix.quality)} (±{formatDistance(liveGeoFix.accuracy)}) •{' '}
                        {liveGeoFix.sampleCount} {liveGeoFix.sampleCount === 1 ? 'sample' : 'samples'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {checkInError && checkInError !== gpsRadarError && (
              <div className="p-3 rounded-xl mct-badge-danger text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{checkInError}</span>
              </div>
            )}

            {checkInSuccess && (
              <div className="p-3 rounded-xl mct-badge-primary text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mct-text-primary shrink-0 mt-0.5" />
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
                    className="w-full text-center tracking-[0.4em] font-mono text-xl py-2.5 rounded-xl mct-input mct-text-primary"
                  />
                </div>

                <button
                  type="submit"
                  disabled={checkInBusy}
                  className="w-full py-3 rounded-xl mct-btn-primary font-semibold text-sm flex items-center justify-center gap-2"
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

      {/* Floating Liquid-Glass Capsule Navigation with Sliding Pill */}
      <LiquidCapsuleNav
        activeId={tab}
        onSelect={(id) => {
          if (id === 'payments') handleOpenPaymentsTab();
          else setTab(id);
        }}
        items={[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'lectures', label: 'Lectures', icon: BookOpen },
          {
            id: 'payments',
            label: 'Payments',
            icon: CreditCard,
            badge: unseenPaymentItems.length,
          },
          { id: 'history', label: 'History', icon: History, badge: unreadNotifCount },
          { id: 'account', label: 'Account', icon: User },
        ]}
      />
    </div>
  );
};
