import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Crosshair,
  DatabaseBackup,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  KeyRound,
  Lock,
  LogOut,
  Power,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  enableSoundAndNotifications,
  isNotificationsSetupDone,
  playSystemSound,
  sendLiveNotification,
  type SystemSoundType,
} from '../lib/sound';
import { subscribeDeviceToWebPush } from '../lib/push';
import { usePortalTheme } from '../lib/theme';
import { getPresenceStatus } from '../lib/presence';
import { getArchiveStatus, type LectureArchiveStatus } from '../lib/lectureArchive';
import {
  exportCourseStorageCsv,
  exportDailyCombinedAttendanceCsv,
  exportLectureAttendanceCsv,
  exportWhitelistRosterCsv,
  parseWhitelistCsv,
} from '../lib/csv';
import {
  exportCourseStoragePdf,
  exportDailyCombinedAttendancePdf,
  exportLectureAttendancePdf,
  exportWhitelistRosterPdf,
} from '../lib/pdf';
import { normalizeRegNo } from '../lib/fingerprint';
import {
  capturePrecisionPosition,
  clampRadiusMeters,
  formatDistance,
} from '../lib/geo';
import {
  isUserLockedOut,
  staffActionRequest,
  type AppState,
  type PortalKind,
} from '../lib/api';
import {
  detectStandaloneMode,
  isPortalMarkedInstalled,
  markPortalInstalled,
} from '../lib/pwa';
import type { Lecture, UserProfile, WhitelistStudent } from '../types';
import { EditLectureModal } from './EditLectureModal';
import { GeofenceControlCard } from './GeofenceControlCard';
import { LiquidThemeToggle } from './LiquidThemeToggle';

const AdminAccountsPanel = lazy(() =>
  import('./AdminAccountsPanel').then((m) => ({ default: m.AdminAccountsPanel }))
);
const AdminAuditLogPanel = lazy(() =>
  import('./AdminAuditLogPanel').then((m) => ({ default: m.AdminAuditLogPanel }))
);
const AdminBackupPanel = lazy(() =>
  import('./AdminBackupPanel').then((m) => ({ default: m.AdminBackupPanel }))
);
const AdminLockdownPanel = lazy(() =>
  import('./AdminLockdownPanel').then((m) => ({ default: m.AdminLockdownPanel }))
);
const AdminTrashPanel = lazy(() =>
  import('./AdminTrashPanel').then((m) => ({ default: m.AdminTrashPanel }))
);
const PastCoursesPanel = lazy(() =>
  import('./PastCoursesPanel').then((m) => ({ default: m.PastCoursesPanel }))
);
const StaffPaymentsPanel = lazy(() =>
  import('./StaffPaymentsPanel').then((m) => ({ default: m.StaffPaymentsPanel }))
);

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface StaffDashboardProps {
  portal: PortalKind;
  user: UserProfile;
  state: AppState;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
}

type StaffTab =
  | 'schedule'
  | 'past'
  | 'attendance'
  | 'payments'
  | 'whitelist'
  | 'requests'
  | 'accounts'
  | 'audit'
  | 'admin'
  | 'backup'
  | 'trash';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

interface QuickRadiusBarProps {
  lecture: Lecture;
  onCommit: (lectureId: string, meters: number) => Promise<void>;
}

const QuickRadiusBar: React.FC<QuickRadiusBarProps> = ({ lecture, onCommit }) => {
  const [draft, setDraft] = useState<string>(String(lecture.geofence_radius_m));
  const [saving, setSaving] = useState(false);

  // Only resync draft when the server value itself actually changes
  useEffect(() => {
    setDraft(String(lecture.geofence_radius_m));
  }, [lecture.geofence_radius_m]);

  const apply = async (meters: number) => {
    const safe = Math.max(5, Math.min(100000, Math.round(meters)));
    setSaving(true);
    setDraft(String(safe));
    try {
      await onCommit(lecture.id, safe);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(draft, 10);
    if (!Number.isFinite(num) || num < 5) {
      setDraft(String(lecture.geofence_radius_m));
      return;
    }
    void apply(num);
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl mct-inset">
      <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar">
        <span className="text-[10.5px] font-semibold text-slate-400 whitespace-nowrap mr-0.5">
          Range:
        </span>
        {([10, 20, 30, 40, 50] as const).map((m) => {
          const active = lecture.geofence_radius_m === m;
          return (
            <button
              key={m}
              type="button"
              disabled={saving}
              onClick={() => void apply(m)}
              className={`px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold whitespace-nowrap shrink-0 ${
                active ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-300'
              }`}
            >
              {m}m
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5 shrink-0">
        <input
          type="text"
          inputMode="numeric"
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '' || /^\d+$/.test(v)) setDraft(v);
          }}
          placeholder="Meters"
          aria-label={`Custom meters for ${lecture.course_code}`}
          className="w-16 px-2 py-1 rounded-lg mct-input text-[11px] font-mono text-right mct-text-primary font-bold"
        />
        <span className="text-[10.5px] text-slate-400">m</span>
        <button
          type="submit"
          disabled={saving}
          className="px-2.5 py-1 rounded-lg mct-btn-tinted text-[10.5px] font-semibold"
        >
          {saving ? 'Saving...' : 'Set'}
        </button>
      </form>
    </div>
  );
};

export const StaffDashboard: React.FC<StaffDashboardProps> = ({
  portal,
  user,
  state,
  onRefresh,
  onLogout,
}) => {
  const isSuperAdmin = user.role === 'super_admin';
  const isSubAdmin = isSuperAdmin && Boolean(user.is_sub_admin);
  const isPrimarySuperAdmin = isSuperAdmin && !isSubAdmin;
  const appShortName = isSuperAdmin ? 'MCT AD' : 'MCT CR';
  const staffDisplayLabel = isPrimarySuperAdmin
    ? 'Admin (MCT AD)'
    : isSubAdmin
    ? `${user.full_name} (Sub-Admin)`
    : `${user.full_name} (${appShortName})`;

  const canSeeTab = (tabId: StaffTab): boolean => {
    const permTab = tabId === 'past' ? 'schedule' : tabId;
    if (!isSuperAdmin) {
      return ['schedule', 'attendance', 'payments', 'whitelist', 'requests', 'accounts'].includes(
        permTab
      );
    }
    if (!isSubAdmin) return true;
    if (tabId === 'backup') return false;
    const allowed = user.allowed_tabs || [];
    return allowed.includes(permTab);
  };

  const [tab, setTab] = useState<StaffTab>(() => {
    if (user.role === 'super_admin' && user.is_sub_admin) {
      const first = (user.allowed_tabs || [])[0] as StaffTab | undefined;
      return first || 'schedule';
    }
    return 'schedule';
  });
  const [showPresenceModal, setShowPresenceModal] = useState(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Tick every 15s so "Xm ago" and the 5-minute online count stay live continuously
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  // Automatically snap Sub-Admin to their first permitted tab if permissions change live
  useEffect(() => {
    if (!canSeeTab(tab)) {
      const ordered: StaffTab[] = [
        'schedule',
        'attendance',
        'payments',
        'whitelist',
        'requests',
        'accounts',
        'audit',
        'admin',
        'trash',
      ];
      const fallback = ordered.find((t) => canSeeTab(t));
      if (fallback) setTab(fallback);
    }
  }, [tab, isSubAdmin, user.allowed_tabs]);
  const [toast, setToast] = useState<string | null>(null);
  const { theme: portalTheme, changeTheme } = usePortalTheme(portal);
  const [notifySetupDone, setNotifySetupDone] = useState<boolean>(() =>
    isNotificationsSetupDone()
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    return detectStandaloneMode() || isPortalMarkedInstalled(portal);
  });

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
      setIsInstalled(false);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      markPortalInstalled(portal, true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [isSuperAdmin]);

  const prevCountsRef = useRef({
    users: state.users.length,
    attendance: state.attendance.length,
    requests: state.changeRequests.length,
    payments: (state.paymentSubmissions || []).length,
    security: state.securityEvents.length,
  });

  // Live notification + default system sound when students sign up, mark attendance, or send requests
  useEffect(() => {
    const prev = prevCountsRef.current;
    if (state.securityEvents.length > prev.security) {
      const latest = state.securityEvents[0];
      if (latest?.event_type === 'device_authenticated') {
        sendLiveNotification(
          `${appShortName} — Device Authenticated`,
          latest.details,
          'notify'
        );
        setToast(`Device Verified: ${latest.owner_name || 'Student'}`);
      } else if (
        latest?.event_type === 'portal_locked' ||
        latest?.event_type === 'portal_lockdown_updated' ||
        latest?.event_type === 'portal_unlocked' ||
        latest?.event_type === 'portal_auto_unlocked'
      ) {
        sendLiveNotification(
          `${appShortName} — Student Portal Status`,
          latest.details,
          latest.event_type === 'portal_locked' ? 'alert' : 'notify'
        );
        setToast(latest.details);
      } else {
        sendLiveNotification(
          `${appShortName} Security Alert`,
          latest?.details || 'Anti-proxy security event recorded.',
          'alert'
        );
        setToast(`Security Alert: ${latest?.details || 'Anti-proxy violation detected'}`);
      }
      setTimeout(() => setToast(null), 5000);
    } else if (state.users.length > prev.users) {
      const newest = state.users[0];
      sendLiveNotification(
        `${appShortName} — New Student Sign-Up`,
        `${newest?.full_name || 'A student'} (${newest?.reg_no || ''}) just signed up.`,
        'notify'
      );
      setToast(`New Sign-Up: ${newest?.full_name || 'Student registered'}`);
      setTimeout(() => setToast(null), 5000);
    } else if (state.attendance.length > prev.attendance) {
      const latest = state.attendance[0];
      const lec = state.lectures.find((l) => l.id === latest?.lecture_id);
      sendLiveNotification(
        `${appShortName} — New Attendance Check-In`,
        `${latest?.full_name || 'A student'} marked attendance for ${lec?.course_code || 'class'}.`,
        'notify'
      );
      setToast(`Attendance Marked: ${latest?.full_name} (${lec?.course_code || 'Class'})`);
      setTimeout(() => setToast(null), 5000);
    } else if ((state.paymentSubmissions || []).length > prev.payments) {
      const latest = (state.paymentSubmissions || [])[0];
      sendLiveNotification(
        `${appShortName} — New Payment Receipt`,
        `${latest?.full_name || 'A student'} (${latest?.reg_no || ''}) uploaded a payment receipt for verification.`,
        'notify'
      );
      setToast(`New Payment Receipt: ${latest?.full_name || 'Student'}`);
      setTimeout(() => setToast(null), 5000);
    } else if (state.changeRequests.length > prev.requests) {
      const latest = state.changeRequests[0];
      sendLiveNotification(
        `${appShortName} — New Student Request`,
        `${latest?.full_name || 'A student'} submitted a profile update request.`,
        'notify'
      );
      setToast(`New Request from ${latest?.full_name || 'student'}`);
      setTimeout(() => setToast(null), 5000);
    }
    prevCountsRef.current = {
      users: state.users.length,
      attendance: state.attendance.length,
      requests: state.changeRequests.length,
      payments: (state.paymentSubmissions || []).length,
      security: state.securityEvents.length,
    };
  }, [
    appShortName,
    state.users,
    state.attendance,
    state.changeRequests,
    state.paymentSubmissions,
    state.securityEvents,
    state.lectures,
  ]);

  const notify = (msg: string, sound: SystemSoundType = 'success') => {
    playSystemSound(sound);
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleInstallApp = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
        setIsInstalled(true);
        markPortalInstalled(portal, true);
        notify(`${appShortName} installed successfully!`);
      }
    } else {
      notify(`Use your browser menu → "Add to Home Screen / Install ${appShortName}"`);
    }
  };

  const handleEnableNotifications = async () => {
    await enableSoundAndNotifications();
    const pushRes = await subscribeDeviceToWebPush(portal);
    setNotifySetupDone(true);
    setToast(
      pushRes.ok
        ? `Live sound & lock-screen push alerts enabled for ${appShortName}!`
        : `Live sound enabled for ${appShortName}! (${pushRes.error || 'Open browser notifications for lock-screen alerts'})`
    );
    setTimeout(() => setToast(null), 5000);
  };

  // Silently sync Web Push subscription if notification permission is already granted
  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      void subscribeDeviceToWebPush(portal);
    }
  }, [portal]);

  // --- Schedule / New Lecture Form ---
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [lecturerName, setLecturerName] = useState('');
  const [venueName, setVenueName] = useState(state.settings.default_venue);
  const [lectureDate, setLectureDate] = useState(todayIso());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [gpsLat, setGpsLat] = useState(String(state.settings.default_lat));
  const [gpsLng, setGpsLng] = useState(String(state.settings.default_lng));
  const [radiusM, setRadiusM] = useState(String(state.settings.default_radius_m));
  const [editingLecture, setEditingLecture] = useState<Lecture | null>(null);

  // --- Attendance Tab State ---
  const [selectedLectureId, setSelectedLectureId] = useState<string>(
    state.lectures[0]?.id || ''
  );
  const [exportDate, setExportDate] = useState(todayIso());
  const [manualSearch, setManualSearch] = useState('');
  const [manualNote, setManualNote] = useState('Forgot phone / No device');
  const [overrideScope, setOverrideScope] = useState<'single' | 'multi'>('single');
  const [multiSessionIds, setMultiSessionIds] = useState<string[]>([]);
  const [batchStudentIds, setBatchStudentIds] = useState<string[]>([]);
  const [overrideBusy, setOverrideBusy] = useState(false);

  // --- Whitelist Tab State ---
  const [wlSearch, setWlSearch] = useState('');
  const [wlFilter, setWlFilter] = useState<'all' | 'flagged' | 'claimed'>('all');
  const [newWlReg, setNewWlReg] = useState('');
  const [newWlName, setNewWlName] = useState('');
  const [editingWlId, setEditingWlId] = useState<string | null>(null);
  const [editWlReg, setEditWlReg] = useState('');
  const [editWlName, setEditWlName] = useState('');

  // --- Super Admin Settings ---
  const [defaultVenue, setDefaultVenue] = useState(state.settings.default_venue);
  const [defaultLat, setDefaultLat] = useState(String(state.settings.default_lat));
  const [defaultLng, setDefaultLng] = useState(String(state.settings.default_lng));
  const [defaultRadius, setDefaultRadius] = useState(String(state.settings.default_radius_m));
  const [lockoutHours, setLockoutHours] = useState(String(state.settings.lockout_hours));

  const runAction = async (payload: Record<string, unknown>, successMsg: string, sound: SystemSoundType = 'success') => {
    const res = await staffActionRequest(portal, payload);
    if (!res.ok) {
      notify(res.error || 'Action failed.', 'alert');
      return null;
    }
    await onRefresh();
    notify(successMsg, sound);
    return res;
  };

  // --- Handlers ---
  const handleCreateLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode.trim() || !courseTitle.trim()) return;
    const code = courseCode.trim().toUpperCase();
    const res = await runAction(
      {
        action: 'create_lecture',
        lecture: {
          course_code: code,
          course_title: courseTitle.trim(),
          lecturer_name: lecturerName.trim() || 'Departmental Lecturer',
          venue_name: venueName.trim() || state.settings.default_venue,
          lecture_date: lectureDate,
          start_time: startTime,
          end_time: endTime,
          gps_lat: parseFloat(gpsLat) || state.settings.default_lat,
          gps_lng: parseFloat(gpsLng) || state.settings.default_lng,
          geofence_radius_m: clampRadiusMeters(radiusM, state.settings.default_radius_m),
        },
      },
      `New course ${code} scheduled for ${lectureDate} (${formatDistance(
        clampRadiusMeters(radiusM, state.settings.default_radius_m)
      )} zone).`
    );
    if (res?.id) setSelectedLectureId(String(res.id));
    setCourseCode('');
    setCourseTitle('');
    setLecturerName('');
  };

  const handleSaveEditedLecture = async (
    lectureId: string,
    updates: {
      course_code: string;
      course_title: string;
      lecturer_name: string;
      venue_name: string;
      lecture_date: string;
      start_time: string;
      end_time: string;
      gps_lat: number;
      gps_lng: number;
      geofence_radius_m: number;
    }
  ): Promise<boolean> => {
    const res = await runAction(
      {
        action: 'update_lecture',
        lecture_id: lectureId,
        lecture: updates,
      },
      `Saved course schedule for ${updates.course_code} (${formatDistance(updates.geofence_radius_m)} zone live!).`
    );
    return Boolean(res?.ok);
  };

  const handleSaveVenue = async (venue: {
    name: string;
    gps_lat: number;
    gps_lng: number;
    geofence_radius_m: number;
  }): Promise<boolean> => {
    const res = await runAction(
      { action: 'save_venue', venue },
      `Saved location "${venue.name}" (${formatDistance(venue.geofence_radius_m)}) for reuse!`
    );
    return Boolean(res?.ok);
  };

  const handleDeleteVenue = async (venueId: string): Promise<void> => {
    await runAction(
      { action: 'delete_venue', venue_id: venueId },
      'Removed saved location.',
      'alert'
    );
  };

  const handleInstantRadiusUpdate = async (lectureId: string, meters: number): Promise<void> => {
    const lec = state.lectures.find((l) => l.id === lectureId);
    const res = await runAction(
      { action: 'update_lecture_radius', lecture_id: lectureId, geofence_radius_m: meters },
      `Live range saved: ${formatDistance(meters)}${lec ? ` for ${lec.course_code}` : ''} — syncing to all devices!`
    );
    if (!res?.ok) return;
  };

  const handleToggleLecture = async (lec: Lecture) => {
    const res = await staffActionRequest(portal, {
      action: 'toggle_lecture',
      lecture_id: lec.id,
    });
    if (!res.ok) {
      notify(res.error || 'Unable to toggle lecture.', 'alert');
      return;
    }
    await onRefresh();
    notify(
      res.is_active
        ? `Attendance OPEN for ${lec.course_code} — PIN: ${res.session_pin}`
        : `Attendance CLOSED for ${lec.course_code}`,
      res.is_active ? 'toggle_on' : 'toggle_off'
    );
  };

  const handleUpdateLectureGps = async (lec: Lecture) => {
    try {
      notify(`Sampling high-accuracy GPS for ${lec.course_code}...`, 'notify');
      const fix = await capturePrecisionPosition({ maxWaitMs: 15000, targetAccuracyM: 20 });
      const isCoarse = fix.quality === 'coarse' || fix.accuracy > 150;
      await runAction(
        {
          action: 'update_lecture_gps',
          lecture_id: lec.id,
          gps_lat: fix.lat,
          gps_lng: fix.lng,
        },
        isCoarse
          ? `Saved ${lec.course_code} GPS (±${formatDistance(fix.accuracy)} COARSE — verify on phone or Edit Map!)`
          : `Locked ${lec.course_code} hall GPS (±${fix.accuracy}m • ${fix.sampleCount} samples)!`,
        isCoarse ? 'alert' : 'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update GPS.', 'alert');
    }
  };

  const handleDeleteLecture = async (lectureId: string) => {
    const confirmMsg = isSuperAdmin
      ? 'Move this lecture and its attendance records to Trash? It will be removed from all tabs and dropdowns, and can be restored from Trash.'
      : 'Delete this lecture and its attendance records? It will be removed from Past Courses, Schedule, and Export dropdowns. Admin can restore it later from Trash.';
    if (!window.confirm(confirmMsg)) {
      return;
    }
    const res = await runAction(
      { action: 'delete_lecture', lecture_id: lectureId },
      isSuperAdmin ? 'Lecture moved to Trash.' : 'Lecture deleted everywhere (backed up to Trash).',
      'alert'
    );
    if (res && selectedLectureId === lectureId) {
      const next = state.lectures.find((l) => l.id !== lectureId);
      setSelectedLectureId(next?.id || '');
    }
  };

  const handleArchiveLecture = async (lec: Lecture, unarchive: boolean) => {
    if (!unarchive && lec.is_active) {
      notify('Turn attendance OFF before moving this class to Past Courses.', 'alert');
      return;
    }
    await runAction(
      { action: 'archive_lecture', lecture_id: lec.id, unarchive },
      unarchive
        ? `Restored ${lec.course_code} back to Schedule & Live.`
        : `Moved ${lec.course_code} to Past Courses (still in Export dropdowns).`,
      unarchive ? 'toggle_on' : 'notify'
    );
  };

  const handleCloneLecture = (lec: Lecture) => {
    setCourseCode(lec.course_code);
    setCourseTitle(lec.course_title);
    setLecturerName(lec.lecturer_name || '');
    setVenueName(lec.venue_name || state.settings.default_venue);
    setLectureDate(todayIso());
    setStartTime(lec.start_time || '09:00');
    setEndTime(lec.end_time || '11:00');
    setGpsLat(String(lec.gps_lat ?? state.settings.default_lat));
    setGpsLng(String(lec.gps_lng ?? state.settings.default_lng));
    setRadiusM(String(lec.geofence_radius_m ?? state.settings.default_radius_m));
    setTab('schedule');
    notify(`Loaded ${lec.course_code} into Schedule form — confirm date & add!`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenInAttendance = (lectureId: string) => {
    setSelectedLectureId(lectureId);
    setTab('attendance');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleManualOverride = async (studentsToMark: WhitelistStudent[]) => {
    const targetIds =
      overrideScope === 'multi'
        ? multiSessionIds
        : selectedLectureId
        ? [selectedLectureId]
        : [];
    if (targetIds.length === 0) {
      notify('Select at least one course lecture session to override.', 'alert');
      return;
    }
    if (studentsToMark.length === 0) return;

    setOverrideBusy(true);
    try {
      const courseLabel = selectedLecture?.course_code || 'selected course';
      const res = await staffActionRequest(portal, {
        action: 'manual_attendance',
        lecture_ids: targetIds,
        students: studentsToMark.map((s) => ({
          student_id: s.id,
          reg_no: s.reg_no,
          full_name: s.full_name,
        })),
        notes: manualNote.trim() || 'Forgot phone / No device',
      });
      if (!res.ok) {
        notify(res.error || 'Override failed.', 'alert');
        return;
      }
      await onRefresh();
      const added = Number((res as Record<string, unknown>).added ?? studentsToMark.length);
      const skipped = Number((res as Record<string, unknown>).skipped ?? 0);
      if (added === 0 && skipped > 0) {
        notify(`Already marked present in ${courseLabel} (${skipped} skipped).`, 'notify');
      } else {
        const msg =
          studentsToMark.length === 1 && targetIds.length === 1
            ? `Marked ${studentsToMark[0].full_name} present for ${courseLabel}.`
            : `Override saved for ${courseLabel}: ${added} marked present${
                skipped > 0 ? `, ${skipped} already present` : ''
              }.`;
        notify(msg, 'success');
      }
      setBatchStudentIds((prev) =>
        prev.filter((id) => !studentsToMark.some((s) => s.id === id))
      );
    } finally {
      setOverrideBusy(false);
    }
  };

  const handleDeleteAttendance = async (recordId: string, isOverrideRecord = false) => {
    if (!isSuperAdmin && !isOverrideRecord) return;
    await runAction(
      { action: 'delete_attendance', record_id: recordId },
      isOverrideRecord ? 'Manual override undone.' : 'Attendance record deleted.',
      'alert'
    );
  };

  const handleAddWhitelistStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeRegNo(newWlReg);
    if (!norm || !newWlName.trim()) return;
    await runAction(
      { action: 'add_whitelist', reg_no: norm, full_name: newWlName.trim() },
      `Added ${newWlName.trim()} (${norm}) to Master Whitelist.`
    );
    setNewWlReg('');
    setNewWlName('');
  };

  const handleSaveWlEdit = async (id: string) => {
    const norm = normalizeRegNo(editWlReg);
    if (!norm || !editWlName.trim()) return;
    await runAction(
      { action: 'edit_whitelist', id, reg_no: norm, full_name: editWlName.trim() },
      'Updated student whitelist record.'
    );
    setEditingWlId(null);
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const parsed = parseWhitelistCsv(String(reader.result || ''));
      if (parsed.length === 0) {
        notify('No valid rows found in CSV. Use columns: reg_no, full_name', 'alert');
        return;
      }
      await runAction(
        { action: 'bulk_whitelist', rows: parsed },
        `Imported ${parsed.length} student record(s) into Master Whitelist.`
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReviewRequest = async (reqId: string, approve: boolean) => {
    await runAction(
      { action: 'review_request', request_id: reqId, approve },
      `Request ${approve ? 'approved (device binding preserved)' : 'rejected'}.`
    );
  };

  const handleUnbindDevice = async (targetUser: UserProfile) => {
    await runAction(
      { action: 'unbind_device', user_id: targetUser.id },
      `Unbound device & cleared any lockout for ${targetUser.full_name}.`
    );
  };

  const handleDeleteUserAccount = async (targetUser: UserProfile) => {
    if (targetUser.id === user.id) return;
    if (!isSuperAdmin && targetUser.role !== 'student') return;
    await runAction(
      { action: 'delete_user', user_id: targetUser.id },
      isSuperAdmin
        ? `Moved ${targetUser.full_name}'s account to Trash.`
        : `Removed student account ${targetUser.full_name}.`,
      'alert'
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    await runAction(
      {
        action: 'save_settings',
        settings: {
          default_venue: defaultVenue.trim(),
          default_lat: parseFloat(defaultLat) || state.settings.default_lat,
          default_lng: parseFloat(defaultLng) || state.settings.default_lng,
          default_radius_m: parseInt(defaultRadius, 10) || 75,
          lockout_hours: parseInt(lockoutHours, 10) || 6,
        },
      },
      'System settings updated.'
    );
  };

  // --- Computed ---
  const lectureArchiveMeta = useMemo(() => {
    const map = new Map<string, LectureArchiveStatus>();
    for (const lec of state.lectures) {
      map.set(lec.id, getArchiveStatus(lec, nowTick));
    }
    return map;
  }, [state.lectures, nowTick]);

  const liveLectures = useMemo(
    () => state.lectures.filter((l) => !lectureArchiveMeta.get(l.id)?.isArchived),
    [state.lectures, lectureArchiveMeta]
  );

  const pastLectures = useMemo(
    () => state.lectures.filter((l) => lectureArchiveMeta.get(l.id)?.isArchived),
    [state.lectures, lectureArchiveMeta]
  );

  const selectedLecture =
    state.lectures.find((l) => l.id === selectedLectureId) || state.lectures[0] || null;
  const effectiveLectureId = selectedLecture?.id || '';
  const selectedCourseCode = selectedLecture?.course_code.toUpperCase() || '';

  const selectedCourseLectures = useMemo(
    () =>
      state.lectures.filter((l) => l.course_code.toUpperCase() === selectedCourseCode),
    [state.lectures, selectedCourseCode]
  );

  // Keep selectedLectureId & multiSessionIds valid whenever lectures or course changes
  useEffect(() => {
    if (!selectedLectureId && state.lectures[0]?.id) {
      setSelectedLectureId(state.lectures[0].id);
    }
  }, [selectedLectureId, state.lectures]);

  useEffect(() => {
    if (selectedCourseLectures.length > 0) {
      setMultiSessionIds(selectedCourseLectures.map((l) => l.id));
    } else {
      setMultiSessionIds([]);
    }
  }, [selectedCourseCode, selectedCourseLectures.length]);

  const selectedLectureRecords = useMemo(
    () => state.attendance.filter((a) => a.lecture_id === effectiveLectureId),
    [state.attendance, effectiveLectureId]
  );

  // Per-course attendance lookup: reg_no (upper) -> Set of lecture_ids attended in selectedCourseCode
  const courseAttendanceByReg = useMemo(() => {
    const courseLecIds = new Set(selectedCourseLectures.map((l) => l.id));
    const map = new Map<string, Map<string, string>>();
    for (const rec of state.attendance) {
      if (!courseLecIds.has(rec.lecture_id)) continue;
      const key = rec.reg_no.toUpperCase();
      let lecMap = map.get(key);
      if (!lecMap) {
        lecMap = new Map<string, string>();
        map.set(key, lecMap);
      }
      lecMap.set(rec.lecture_id, rec.mode);
    }
    return map;
  }, [state.attendance, selectedCourseLectures]);

  const targetOverrideLectureIds = useMemo(
    () =>
      overrideScope === 'multi'
        ? multiSessionIds
        : effectiveLectureId
        ? [effectiveLectureId]
        : [],
    [overrideScope, multiSessionIds, effectiveLectureId]
  );

  const selectedLectureOverrides = useMemo(
    () => selectedLectureRecords.filter((r) => r.mode === 'manual_override'),
    [selectedLectureRecords]
  );

  // Per-course dedicated attendance storage summary
  const courseBuckets = useMemo(() => {
    const map = new Map<
      string,
      { course_code: string; course_title: string; sessions: number; checkins: number; latestLectureId: string }
    >();
    for (const lec of state.lectures) {
      const code = lec.course_code.toUpperCase();
      const existing = map.get(code) || {
        course_code: code,
        course_title: lec.course_title,
        sessions: 0,
        checkins: 0,
        latestLectureId: lec.id,
      };
      existing.sessions += 1;
      existing.checkins += state.attendance.filter((a) => a.lecture_id === lec.id).length;
      map.set(code, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.course_code.localeCompare(b.course_code));
  }, [state.lectures, state.attendance]);

  const flaggedCount = useMemo(
    () => state.whitelist.filter((w) => w.needs_reg_update).length,
    [state.whitelist]
  );

  const filteredWhitelist = useMemo(() => {
    const q = wlSearch.trim().toLowerCase();
    return state.whitelist.filter((w) => {
      if (wlFilter === 'flagged' && !w.needs_reg_update) return false;
      if (wlFilter === 'claimed' && !w.claimed_by) return false;
      if (!q) return true;
      return (
        w.full_name.toLowerCase().includes(q) ||
        w.reg_no.toLowerCase().includes(q) ||
        String(w.sn) === q
      );
    });
  }, [state.whitelist, wlSearch, wlFilter]);

  const manualCandidates = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    if (!q) return [];
    return state.whitelist
      .filter(
        (w) =>
          w.full_name.toLowerCase().includes(q) ||
          w.reg_no.toLowerCase().includes(q) ||
          String(w.sn) === q
      )
      .slice(0, 12);
  }, [state.whitelist, manualSearch]);

  const pendingReqCount = state.changeRequests.filter((r) => r.status === 'pending').length;
  const pendingPayCount = (state.paymentSubmissions || []).filter(
    (s) => s.status === 'pending' || s.status === 'under_review'
  ).length;
  const studentAccountsCount = state.users.filter((u) => u.role === 'student').length;
  const trashCount = (state.trash || []).length;

  const studentPresenceList = useMemo(() => {
    return state.users
      .filter((u) => u.role === 'student')
      .map((u) => ({
        user: u,
        presence: getPresenceStatus(u.last_seen_at, nowTick),
        seenMs: u.last_seen_at ? Date.parse(u.last_seen_at) || 0 : 0,
      }))
      .sort((a, b) => {
        if (a.presence.isOnline !== b.presence.isOnline) {
          return a.presence.isOnline ? -1 : 1;
        }
        return b.seenMs - a.seenMs;
      });
  }, [state.users, nowTick]);

  const onlineStudents = useMemo(
    () => studentPresenceList.filter((item) => item.presence.isOnline),
    [studentPresenceList]
  );

  return (
    <div className="min-h-screen overflow-x-hidden mct-canvas text-slate-100 pb-12">
      {/* Clean Responsive Header (Zero overflow on mobile) */}
      <header className="sticky top-0 z-20 mct-header px-3.5 sm:px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center mct-badge-primary shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate leading-tight">
                {isPrimarySuperAdmin
                  ? 'Super Admin'
                  : isSubAdmin
                  ? 'Sub-Admin'
                  : 'Course Rep'}
              </div>
              <p className="text-[11px] text-slate-400 truncate leading-tight mt-0.5">
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-4 inset-x-3.5 sm:inset-x-auto sm:bottom-5 sm:right-5 z-50 sm:max-w-sm px-4 py-3 rounded-xl mct-btn-primary text-xs font-semibold shadow-2xl flex items-center gap-2 pointer-events-none">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="min-w-0 break-words">{toast}</span>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-3.5 sm:px-4 py-4 sm:py-5 space-y-4 sm:space-y-5">
        {/* Global Live Student Portal Lockdown Status Banner (Actionable for Admin, Informative for CR) */}
        {state.settings.student_portal_locked && (
          <div className="rounded-2xl bg-rose-950/45 border border-rose-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl mct-badge-danger flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-wider text-rose-300">
                  Student Portal (MCT AS) Is Currently Locked Down
                </div>
                <p className="text-xs text-rose-100 whitespace-pre-wrap">
                  Notice shown to students: &ldquo;{state.settings.student_lockdown_message}&rdquo;
                </p>
                {state.settings.student_lockdown_until && (
                  <p className="text-[11px] mct-text-primary">
                    Scheduled auto-unlock:{' '}
                    {new Date(state.settings.student_lockdown_until).toLocaleString()}
                  </p>
                )}
              </div>
            </div>
            {isSuperAdmin && canSeeTab('admin') && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('admin')}
                  className="px-3 py-2 rounded-xl mct-btn-ghost text-xs font-semibold"
                >
                  Edit Notice
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      {
                        action: 'set_portal_lockdown',
                        locked: false,
                        message: '',
                        unlock_at: null,
                      },
                      'Student Portal (MCT AS) unlocked and back online!',
                      'toggle_on'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-bold"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Unlock Now
                </button>
              </div>
            )}
          </div>
        )}

        {/* Smart Setup Bar: Disappears automatically once BOTH Install and Sound/Notifications are enabled */}
        {(!isInstalled || !notifySetupDone) && (
          <div className="rounded-2xl mct-surface-hero p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                Quick {appShortName} Setup
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Install the app and enable live sound alerts for student sign-ups and attendance.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {!isInstalled && (
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Install {appShortName} App
                </button>
              )}
              {!notifySetupDone && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Enable Sound & Notifications
                </button>
              )}
            </div>
          </div>
        )}

        {/* Top Metrics (with clickable Live Online Students counter — 5m window) */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setShowPresenceModal(true)}
            className="col-span-2 md:col-span-1 text-left rounded-2xl mct-surface-hero p-3 sm:p-4 min-w-0 cursor-pointer hover:brightness-105 transition"
            title="Tap to see online students and last seen times"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold mct-text-primary truncate flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full animate-pulse shrink-0"
                  style={{ backgroundColor: 'var(--mct-primary-text)' }}
                />
                Online Now
              </span>
              <span className="text-[10px] font-mono mct-badge-primary px-1.5 py-0.5 rounded-full shrink-0">
                5m
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1 flex items-baseline gap-2">
              <span>{onlineStudents.length}</span>
              <span className="text-[11px] font-normal text-slate-400 md:hidden">
                of {studentAccountsCount} • Tap for last seen
              </span>
            </div>
            <div className="hidden md:block text-[11px] text-slate-400 mt-0.5">
              Tap to view last seen
            </div>
          </button>

          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Whitelist</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{state.whitelist.length}</div>
            <div className={`hidden sm:block text-[11px] mt-0.5 ${flaggedCount > 0 ? 'text-rose-400' : 'text-slate-500'}`}>
              {flaggedCount} flagged for reg fix
            </div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Active Classes</div>
            <div className="text-xl sm:text-2xl font-bold mct-text-primary mt-0.5 sm:mt-1">
              {state.lectures.filter((l) => l.is_active).length}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">
              {liveLectures.length} live • {pastLectures.length} past
            </div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Check-Ins</div>
            <div className="text-xl sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">{state.attendance.length}</div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Online + Offline + Manual</div>
          </div>
          <div className="rounded-2xl mct-surface p-3 sm:p-4 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-400 truncate">Requests</div>
            <div className={`text-xl sm:text-2xl font-bold mt-0.5 sm:mt-1 ${pendingReqCount > 0 ? 'mct-text-primary' : 'text-white'}`}>
              {pendingReqCount}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-0.5">
              {state.securityEvents.length} security events
            </div>
          </div>
        </div>

        {/* Navigation Tabs (clean edge-to-edge swipe strip on mobile, no ugly scrollbar) */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto mct-no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 pb-1 snap-x">
          {(
            [
              { id: 'schedule', label: 'Schedule & Live ON/OFF', icon: CalendarPlus },
              {
                id: 'past' as const,
                label: `Past Courses (${pastLectures.length})`,
                icon: Archive,
              },
              { id: 'attendance', label: 'Attendance & Export', icon: ClipboardList },
              {
                id: 'payments',
                label: `Payments & Textbooks (${pendingPayCount})`,
                icon: CreditCard,
              },
              { id: 'whitelist', label: `Whitelist (${state.whitelist.length})`, icon: Users },
              { id: 'requests', label: `Requests & Devices (${pendingReqCount})`, icon: Smartphone },
              {
                id: 'accounts' as const,
                label: `Accounts (${studentAccountsCount})`,
                icon: UserCheck,
              },
              ...(isSuperAdmin
                ? [
                    {
                      id: 'audit' as const,
                      label: `Audit Log (${state.securityEvents.length})`,
                      icon: ShieldAlert,
                    },
                    {
                      id: 'admin' as const,
                      label: 'System Control',
                      icon: Settings,
                    },
                    ...(isPrimarySuperAdmin
                      ? [
                          {
                            id: 'backup' as const,
                            label: 'Backup',
                            icon: DatabaseBackup,
                          },
                        ]
                      : []),
                    {
                      id: 'trash' as const,
                      label: `Trash (${trashCount})`,
                      icon: Trash2,
                    },
                  ]
                : []),
            ] as const
          )
            .filter(({ id }) => canSeeTab(id))
            .map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                tab === id ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: SCHEDULE & LIVE CONTROL */}
        {tab === 'schedule' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Create Lecture Form */}
            <form
              onSubmit={handleCreateLecture}
              className="lg:col-span-5 rounded-2xl mct-surface p-5 space-y-3.5 h-fit"
            >
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 mct-text-primary" />
                Schedule New Course
              </h2>

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="Course Code (MCT 101)"
                  className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                />
                <input
                  type="date"
                  required
                  value={lectureDate}
                  onChange={(e) => setLectureDate(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                />
              </div>

              <input
                required
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                placeholder="Course Title (e.g. Engineering Mechanics)"
                className="w-full px-3 py-2 rounded-xl mct-input text-xs"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={lecturerName}
                  onChange={(e) => setLecturerName(e.target.value)}
                  placeholder="Lecturer Name"
                  className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                />
                <input
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="Venue / Lecture Hall"
                  className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="text-[10px] text-slate-400">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-[10px] text-slate-400">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                  />
                </div>
              </div>

              {/* Precision Multi-Sample Geofencing, Saved Locations & Radius Studio */}
              <GeofenceControlCard
                gpsLat={gpsLat}
                gpsLng={gpsLng}
                radiusM={radiusM}
                venueName={venueName}
                savedVenues={state.savedVenues || []}
                onChangeLat={setGpsLat}
                onChangeLng={setGpsLng}
                onChangeRadius={setRadiusM}
                onChangeVenueName={setVenueName}
                onSaveVenue={handleSaveVenue}
                onDeleteVenue={handleDeleteVenue}
                onCaptureFeedback={(msg, isWarning) =>
                  notify(msg, isWarning ? 'alert' : 'success')
                }
              />

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl mct-btn-primary text-xs font-semibold"
              >
                Schedule New Course
              </button>
            </form>

            {/* Lecture List with ON/OFF Switch */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-white">
                  Scheduled Courses &amp; Live Window ({liveLectures.length})
                </h2>
                {pastLectures.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('past')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl mct-btn-tinted text-[11px] font-semibold"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Past Courses ({pastLectures.length})
                  </button>
                )}
              </div>

              {liveLectures.length === 0 ? (
                <div className="rounded-2xl mct-surface py-10 px-4 text-center space-y-2.5">
                  <div className="w-10 h-10 rounded-2xl mct-badge-primary mx-auto flex items-center justify-center">
                    <Archive className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-white">
                    {pastLectures.length > 0
                      ? 'Schedule & Live is clean and uncluttered'
                      : 'No courses scheduled yet'}
                  </h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    {pastLectures.length > 0
                      ? `${pastLectures.length} older ${
                          pastLectures.length === 1 ? 'course has' : 'courses have'
                        } moved to Past Courses automatically after 15 hours (and remain in Export dropdowns).`
                      : 'Create your first course using the form on the left to open live attendance.'}
                  </p>
                  {pastLectures.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('past')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Open Past Courses ({pastLectures.length})
                    </button>
                  )}
                </div>
              ) : (
                liveLectures.map((lec) => {
                  const count = state.attendance.filter((a) => a.lecture_id === lec.id).length;
                  const meta = lectureArchiveMeta.get(lec.id);
                  return (
                    <div
                      key={lec.id}
                      className={`rounded-2xl p-4 space-y-3 ${
                        lec.is_active ? 'mct-surface-hero' : 'mct-surface'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold mct-text-primary">
                              {lec.course_code}
                            </span>
                            <span className="text-xs text-slate-400">
                              {lec.lecture_date} • {lec.start_time}–{lec.end_time}
                            </span>
                            <span className="text-xs px-2 py-0.5 rounded-full mct-badge-muted">
                              {count} present
                            </span>
                            {!lec.is_active && meta?.reason === 'countdown' && (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full mct-badge-primary"
                                title="Closed classes move automatically to Past Courses after 15 hours"
                              >
                                <Clock className="w-3 h-3" />
                                Archives in {meta.countdownLabel}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-white break-words">
                            {lec.course_title}
                          </h3>
                          <p className="text-xs text-slate-400 break-words">
                            {lec.venue_name} • GPS: {lec.gps_lat.toFixed(4)}, {lec.gps_lng.toFixed(4)}{' '}
                            (<strong className="mct-text-primary">{formatDistance(lec.geofence_radius_m)}</strong>)
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto sm:shrink-0">
                          <button
                            onClick={() => handleToggleLecture(lec)}
                            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold ${
                              lec.is_active ? 'mct-btn-danger-solid' : 'mct-btn-primary'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {lec.is_active ? 'Turn OFF' : 'Turn ON'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLecture(lec)}
                            title="Edit Course Schedule, Venue GPS & Radius"
                            aria-label="Edit Course Schedule and Geofence"
                            className="p-2.5 sm:p-2 rounded-xl mct-btn-tinted shrink-0"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {!lec.is_active && (
                            <button
                              type="button"
                              onClick={() => void handleArchiveLecture(lec, false)}
                              title="Move to Past Courses now"
                              aria-label="Move to Past Courses"
                              className="p-2.5 sm:p-2 rounded-xl mct-btn-ghost shrink-0"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteLecture(lec.id)}
                            title="Delete Lecture"
                            aria-label="Delete Lecture"
                            className="p-2.5 sm:p-2 rounded-xl mct-btn-danger shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Instant Live Coverage Range Control (10–50m pills + custom meter box — saves straight to server!) */}
                      <QuickRadiusBar
                        lecture={lec}
                        onCommit={handleInstantRadiusUpdate}
                      />

                      {lec.is_active && lec.session_pin && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl mct-bg-primary-soft border mct-border-primary">
                          <div className="flex items-center gap-2 flex-wrap text-xs mct-text-primary-soft">
                            <KeyRound className="w-4 h-4 mct-text-primary shrink-0" />
                            <span>Active PIN:</span>
                            <strong className="font-mono text-base tracking-widest text-white">
                              {lec.session_pin}
                            </strong>
                          </div>
                          <button
                            onClick={() => handleUpdateLectureGps(lec)}
                            className="text-[11px] mct-text-primary hover:underline flex items-center gap-1 self-start sm:self-center cursor-pointer"
                          >
                            <Crosshair className="w-3 h-3" />
                            Update Venue GPS
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 1B: PAST COURSES ARCHIVE (AUTO-MOVED AFTER 15 HOURS) */}
        {tab === 'past' && canSeeTab('schedule') && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Past Courses...</div>}>
            <PastCoursesPanel
              pastLectures={pastLectures}
              allLectures={state.lectures}
              attendance={state.attendance}
              whitelistCount={state.whitelist.length}
              archiveMeta={lectureArchiveMeta}
              nowTick={nowTick}
              staffDisplayLabel={staffDisplayLabel}
              pdfAccentTheme={isSuperAdmin ? 'amber' : 'sky'}
              onRestoreToLive={(lec) => handleArchiveLecture(lec, true)}
              onDeleteLecture={handleDeleteLecture}
              onCloneLecture={handleCloneLecture}
              onOpenInAttendance={handleOpenInAttendance}
              onEditLecture={(lec) => setEditingLecture(lec)}
            />
          </Suspense>
        )}

        {/* TAB 2: ATTENDANCE LISTS, EXPORTS & MANUAL OVERRIDE */}
        {tab === 'attendance' && (
          <div className="space-y-5">
            {/* Per-Course Dedicated Storage Buckets */}
            {courseBuckets.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 mct-text-primary" />
                  Course Attendance Storage ({courseBuckets.length} Courses)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {courseBuckets.map((c) => {
                    const courseLecs = state.lectures.filter(
                      (l) => l.course_code.toUpperCase() === c.course_code
                    );
                    const courseLecIds = new Set(courseLecs.map((l) => l.id));
                    const courseRecs = state.attendance.filter((a) =>
                      courseLecIds.has(a.lecture_id)
                    );
                    return (
                      <div
                        key={c.course_code}
                        onClick={() => setSelectedLectureId(c.latestLectureId)}
                        className="text-left rounded-xl mct-surface hover:border-white/20 p-3.5 transition space-y-2 cursor-pointer"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold mct-text-primary">
                            {c.course_code}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full mct-badge-muted">
                            {c.checkins} records
                          </span>
                        </div>
                        <div className="text-xs text-white font-medium truncate">
                          {c.course_title}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-slate-400">
                            {c.sessions} session(s)
                          </span>
                          <div
                            className="flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                exportCourseStorageCsv(
                                  c.course_code,
                                  c.course_title,
                                  courseLecs,
                                  courseRecs
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg mct-btn-tinted text-[10px] font-semibold"
                              title="Export Course Storage CSV"
                            >
                              <FileSpreadsheet className="w-3 h-3" />
                              CSV
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportCourseStoragePdf(
                                  c.course_code,
                                  c.course_title,
                                  courseLecs,
                                  courseRecs,
                                  staffDisplayLabel,
                                  isSuperAdmin ? 'amber' : 'sky'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg mct-btn-primary text-[10px] font-semibold"
                              title="Export Watermarked Course PDF"
                            >
                              <FileText className="w-3 h-3" />
                              PDF
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Controls & Exports */}
            <div className="rounded-2xl mct-surface p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto">
                <select
                  value={selectedLectureId}
                  onChange={(e) => setSelectedLectureId(e.target.value)}
                  className="w-full sm:w-auto min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                >
                  {state.lectures.map((l) => {
                    const isPast = Boolean(lectureArchiveMeta.get(l.id)?.isArchived);
                    return (
                      <option key={l.id} value={l.id}>
                        {l.course_code} — {l.lecture_date} ({l.start_time})
                        {isPast ? ' • Past' : l.is_active ? ' • LIVE' : ''}
                      </option>
                    );
                  })}
                </select>
                {selectedLecture && (
                  <div className="grid grid-cols-2 sm:flex items-center gap-2">
                    <button
                      onClick={() =>
                        exportLectureAttendanceCsv(selectedLecture, selectedLectureRecords)
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Lecture CSV
                    </button>
                    <button
                      onClick={() =>
                        exportLectureAttendancePdf(
                          selectedLecture,
                          selectedLectureRecords,
                          staffDisplayLabel,
                          isSuperAdmin ? 'amber' : 'sky'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Lecture PDF
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto">
                <input
                  type="date"
                  value={exportDate}
                  onChange={(e) => setExportDate(e.target.value)}
                  className="w-full sm:w-auto min-w-0 px-3 py-2 rounded-xl mct-input text-xs"
                />
                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <button
                    onClick={() =>
                      exportDailyCombinedAttendanceCsv(exportDate, state.lectures, state.attendance)
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Day CSV
                  </button>
                  <button
                    onClick={() =>
                      exportDailyCombinedAttendancePdf(
                        exportDate,
                        state.lectures,
                        state.attendance,
                        staffDisplayLabel,
                        isSuperAdmin ? 'amber' : 'sky'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Day PDF
                  </button>
                </div>
              </div>
            </div>

            {/* Enhanced Course-Aware Manual Attendance Override Console */}
            <div className="rounded-2xl mct-surface p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <UserCheck className="w-4 h-4 mct-text-primary" />
                    Course Attendance Override (Student Without Phone / Device)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Pick the exact course and lecture session(s), then mark one or multiple students
                    present. Saved directly into that course&apos;s attendance storage &amp; PDF exports.
                  </p>
                </div>

                {/* Single Session vs Multi-Session Course Override Toggle */}
                <div className="grid grid-cols-2 sm:flex items-center gap-1.5 w-full sm:w-auto sm:shrink-0">
                  <button
                    type="button"
                    onClick={() => setOverrideScope('single')}
                    className={`px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-semibold text-center ${
                      overrideScope === 'single' ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                    }`}
                  >
                    Single Session
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverrideScope('multi')}
                    className={`px-3 py-2 sm:py-1.5 rounded-xl text-[11px] font-semibold text-center ${
                      overrideScope === 'multi' ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-400'
                    }`}
                  >
                    Multi-Session
                  </button>
                </div>
              </div>

              {state.lectures.length === 0 ? (
                <div className="rounded-xl mct-inset p-4 text-xs text-slate-400 text-center">
                  Schedule a lecture in the <strong>Schedule &amp; Live ON/OFF</strong> tab first to
                  record course attendance overrides.
                </div>
              ) : (
                <>
                  {/* Step 1: Course Selector Pills */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      1. Target Course ({courseBuckets.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {courseBuckets.map((c) => {
                        const isSelectedCourse = c.course_code === selectedCourseCode;
                        return (
                          <button
                            key={c.course_code}
                            type="button"
                            onClick={() => {
                              setSelectedLectureId(c.latestLectureId);
                              setBatchStudentIds([]);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold flex items-center gap-1.5 ${
                              isSelectedCourse
                                ? 'mct-btn-primary'
                                : 'mct-btn-ghost text-slate-300'
                            }`}
                          >
                            <span>{c.course_code}</span>
                            <span className="text-[10px] opacity-80">
                              ({c.sessions} {c.sessions === 1 ? 'session' : 'sessions'})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Target Session(s) Confirmation Banner */}
                  <div className="rounded-xl mct-inset mct-border-primary p-3.5 space-y-2.5">
                    {overrideScope === 'single' && selectedLecture ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="space-y-0.5 text-xs">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold mct-text-primary">
                              {selectedLecture.course_code}
                            </span>
                            <span className="text-white font-semibold">
                              {selectedLecture.course_title}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                                selectedLecture.is_active ? 'mct-badge-primary' : 'mct-badge-muted'
                              }`}
                            >
                              {selectedLecture.is_active ? 'LIVE' : 'CLOSED'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Session: {selectedLecture.lecture_date} • {selectedLecture.start_time}–
                            {selectedLecture.end_time} • {selectedLecture.venue_name} •{' '}
                            <strong className="text-slate-200">
                              {selectedLectureRecords.length} present
                            </strong>
                          </div>
                        </div>

                        {selectedCourseLectures.length > 1 && (
                          <select
                            value={effectiveLectureId}
                            onChange={(e) => setSelectedLectureId(e.target.value)}
                            className="px-3 py-1.5 rounded-xl mct-input text-xs shrink-0"
                          >
                            {selectedCourseLectures.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.lecture_date} ({l.start_time}–{l.end_time})
                                {l.is_active ? ' • LIVE' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                          <span className="font-semibold text-white">
                            Select {selectedCourseCode} Sessions to Override ({multiSessionIds.length}/
                            {selectedCourseLectures.length} selected)
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setMultiSessionIds(selectedCourseLectures.map((l) => l.id))
                              }
                              className="text-[11px] mct-text-primary hover:underline cursor-pointer"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={() => setMultiSessionIds([])}
                              className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {selectedCourseLectures.map((l) => {
                            const checked = multiSessionIds.includes(l.id);
                            return (
                              <label
                                key={l.id}
                                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                                  checked
                                    ? 'mct-bg-primary-soft mct-border-primary text-white'
                                    : 'bg-white/[0.02] border-white/10 text-slate-400'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setMultiSessionIds((prev) => [...prev, l.id]);
                                    } else {
                                      setMultiSessionIds((prev) =>
                                        prev.filter((id) => id !== l.id)
                                      );
                                    }
                                  }}
                                  style={{ accentColor: 'var(--mct-primary)' }}
                                  className="w-3.5 h-3.5 shrink-0"
                                />
                                <span className="truncate font-mono text-[11px]">
                                  {l.lecture_date} • {l.start_time}
                                </span>
                                {l.is_active && (
                                  <span className="ml-auto text-[9px] px-1.5 py-0.5 rounded mct-badge-primary font-bold">
                                    LIVE
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step 3: Quick Reason Presets + Custom Note */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        'Forgot phone / No device',
                        'Dead battery',
                        'Phone damaged / lost',
                        'Network / GPS issue',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setManualNote(preset)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                            manualNote === preset
                              ? 'mct-btn-tinted'
                              : 'mct-btn-ghost text-slate-400'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      value={manualNote}
                      onChange={(e) => setManualNote(e.target.value)}
                      placeholder="Custom override reason..."
                      className="md:w-64 px-3 py-1.5 rounded-xl mct-input text-xs"
                    />
                  </div>

                  {/* Step 4: Student Search + Multi-Select Batch Action */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={manualSearch}
                        onChange={(e) => setManualSearch(e.target.value)}
                        placeholder={`Search MCT students by name, Reg No, or S/N to mark present in ${selectedCourseCode}...`}
                        className="w-full pl-10 pr-3 py-2.5 rounded-xl mct-input text-xs"
                      />
                    </div>
                    {batchStudentIds.length > 0 && (
                      <button
                        type="button"
                        disabled={overrideBusy || targetOverrideLectureIds.length === 0}
                        onClick={() => {
                          const picked = state.whitelist.filter((w) =>
                            batchStudentIds.includes(w.id)
                          );
                          void handleManualOverride(picked);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl mct-btn-primary text-xs font-bold shrink-0"
                      >
                        <UserCheck className="w-4 h-4" />
                        {overrideBusy
                          ? 'Marking...'
                          : `Mark ${batchStudentIds.length} Selected Present • ${selectedCourseCode}`}
                      </button>
                    )}
                  </div>

                  {/* Matching Students with Live Per-Course Attendance Status */}
                  {manualCandidates.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {manualCandidates.map((s) => {
                        const attendedMap = courseAttendanceByReg.get(s.reg_no.toUpperCase());
                        const attendedCount = attendedMap ? attendedMap.size : 0;
                        const totalCourseSessions = selectedCourseLectures.length;
                        const missingTargetIds = targetOverrideLectureIds.filter(
                          (lid) => !attendedMap?.has(lid)
                        );
                        const singleMode =
                          overrideScope === 'single' && effectiveLectureId
                            ? attendedMap?.get(effectiveLectureId)
                            : undefined;
                        const alreadyCovered =
                          targetOverrideLectureIds.length > 0 && missingTargetIds.length === 0;
                        const isBatchChecked = batchStudentIds.includes(s.id);

                        return (
                          <div
                            key={s.id}
                            className={`flex items-center justify-between gap-2.5 p-3 rounded-xl border text-xs transition ${
                              alreadyCovered
                                ? 'mct-inset opacity-85'
                                : isBatchChecked
                                ? 'mct-bg-primary-soft mct-border-primary'
                                : 'mct-inset'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {!alreadyCovered && (
                                <input
                                  type="checkbox"
                                  checked={isBatchChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setBatchStudentIds((prev) => [...prev, s.id]);
                                    } else {
                                      setBatchStudentIds((prev) =>
                                        prev.filter((id) => id !== s.id)
                                      );
                                    }
                                  }}
                                  style={{ accentColor: 'var(--mct-primary)' }}
                                  className="mt-1 w-3.5 h-3.5 shrink-0 cursor-pointer"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">
                                  {s.full_name}
                                </div>
                                <div className="font-mono text-[11px] text-slate-400 truncate">
                                  {s.reg_no} • S/N {s.sn}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {selectedCourseCode} record:{' '}
                                  <strong className="mct-text-primary">
                                    {attendedCount}/{totalCourseSessions}
                                  </strong>{' '}
                                  {totalCourseSessions === 1 ? 'session' : 'sessions'}
                                </div>
                              </div>
                            </div>

                            {alreadyCovered ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg mct-badge-primary text-[10px] font-bold shrink-0">
                                <CheckCircle2 className="w-3 h-3" />
                                {singleMode
                                  ? `Present (${singleMode.replace('_', ' ')})`
                                  : 'All Marked'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={overrideBusy || targetOverrideLectureIds.length === 0}
                                onClick={() => void handleManualOverride([s])}
                                className="px-3 py-1.5 rounded-lg mct-btn-primary text-[11px] font-semibold shrink-0"
                              >
                                {overrideScope === 'multi'
                                  ? `Mark (${missingTargetIds.length})`
                                  : `Mark ${selectedCourseCode}`}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Recent Manual Overrides in Selected Session (Quick Undo for CR & Admin) */}
                  {selectedLectureOverrides.length > 0 && (
                    <div className="pt-3 border-t border-white/10 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Manual Overrides in {selectedCourseCode} ({selectedLectureOverrides.length})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedLectureOverrides.map((ov) => (
                          <div
                            key={ov.id}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl mct-inset text-[11px]"
                          >
                            <span className="text-white font-medium">{ov.full_name}</span>
                            <span className="text-slate-400">({ov.notes || 'Override'})</span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttendance(ov.id, true)}
                              title="Undo Manual Override"
                              className="text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                            >
                              Undo
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Attendance Records Table */}
            <div className="rounded-2xl mct-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-white">
                  Checked-In Students ({selectedLectureRecords.length})
                  {selectedLecture ? ` — ${selectedLecture.course_code} (${selectedLecture.lecture_date})` : ''}
                </h3>
              </div>
              {selectedLectureRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No students have checked into this lecture yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-black/35 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-4 py-3">Reg No</th>
                        <th className="px-4 py-3">Full Name</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Mode &amp; Reason</th>
                        <th className="px-4 py-3">Distance</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {selectedLectureRecords.map((rec) => {
                        const isManual = rec.mode === 'manual_override';
                        const canRemove = isSuperAdmin || isManual;
                        return (
                          <tr key={rec.id} className="hover:bg-white/[0.03]">
                            <td className="px-4 py-3 font-mono mct-text-primary">{rec.reg_no}</td>
                            <td className="px-4 py-3 text-white font-medium">{rec.full_name}</td>
                            <td className="px-4 py-3 text-slate-400">
                              {new Date(rec.checked_in_at).toLocaleTimeString()}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded capitalize text-[11px] font-medium ${
                                  isManual ? 'mct-badge-primary' : 'mct-badge-muted'
                                }`}
                              >
                                {rec.mode.replace('_', ' ')}
                              </span>
                              {rec.notes && (
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {rec.notes}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-400">
                              {rec.distance_m != null ? `${rec.distance_m}m` : '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {canRemove ? (
                                <button
                                  onClick={() => void handleDeleteAttendance(rec.id, isManual)}
                                  className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 text-[11px] font-medium cursor-pointer"
                                  title={isManual ? 'Undo Manual Override' : 'Delete Attendance Record'}
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline" />
                                  {isManual && !isSuperAdmin ? 'Undo' : ''}
                                </button>
                              ) : (
                                <span className="text-slate-600">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: MASTER WHITELIST (170+ MCT STUDENTS) */}
        {tab === 'whitelist' && (
          <div className="space-y-4">
            {/* Add Unlisted Student + Bulk CSV */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <form
                onSubmit={handleAddWhitelistStudent}
                className="lg:col-span-8 rounded-2xl mct-surface p-4 flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  required
                  value={newWlReg}
                  onChange={(e) => setNewWlReg(e.target.value)}
                  placeholder="Reg No (e.g. 2025030221234)"
                  className="sm:w-48 px-3 py-2 rounded-xl mct-input text-xs font-mono"
                />
                <input
                  required
                  value={newWlName}
                  onChange={(e) => setNewWlName(e.target.value)}
                  placeholder="Unlisted / Carryover Student Full Name"
                  className="flex-1 px-3 py-2 rounded-xl mct-input text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl mct-btn-primary text-xs font-semibold shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Student
                </button>
              </form>

              <label className="lg:col-span-4 rounded-2xl mct-surface border-dashed mct-border-primary hover:bg-white/[0.03] p-4 flex items-center justify-center gap-2 text-xs text-slate-300 cursor-pointer transition">
                <Upload className="w-4 h-4 mct-text-primary" />
                <span>Bulk Import Whitelist CSV</span>
                <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
              </label>
            </div>

            {/* Search & Filters */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={wlSearch}
                  onChange={(e) => setWlSearch(e.target.value)}
                  placeholder="Search MCT students by name, Reg No, or S/N..."
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl mct-input text-xs"
                />
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'all', label: `All (${state.whitelist.length})` },
                    { id: 'flagged', label: `Flagged (${flaggedCount})` },
                    {
                      id: 'claimed',
                      label: `Registered (${state.whitelist.filter((w) => w.claimed_by).length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setWlFilter(f.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-medium ${
                      wlFilter === f.id ? 'mct-btn-tinted' : 'mct-btn-ghost text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    exportWhitelistRosterCsv(filteredWhitelist, wlFilter.toUpperCase())
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mct-btn-tinted text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportWhitelistRosterPdf(
                      filteredWhitelist,
                      wlFilter.toUpperCase(),
                      staffDisplayLabel,
                      isSuperAdmin ? 'amber' : 'sky'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mct-btn-primary text-xs font-semibold"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            </div>

            {/* Whitelist Table */}
            <div className="rounded-2xl mct-surface overflow-hidden">
              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#060a13] text-slate-400 uppercase text-[10px] sticky top-0 border-b border-white/10">
                    <tr>
                      <th className="px-4 py-3">S/N</th>
                      <th className="px-4 py-3">Full Name</th>
                      <th className="px-4 py-3">Reg No</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredWhitelist.map((w) => {
                      const isEditing = editingWlId === w.id;
                      return (
                        <tr key={w.id} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5 text-slate-500 font-mono">{w.sn}</td>
                          <td className="px-4 py-2.5">
                            {isEditing ? (
                              <input
                                value={editWlName}
                                onChange={(e) => setEditWlName(e.target.value)}
                                className="w-full px-2 py-1 rounded mct-input mct-border-primary"
                              />
                            ) : (
                              <div>
                                <div className="text-white font-medium">{w.full_name}</div>
                                {w.flag_reason && (
                                  <div className="text-[10px] text-rose-400">{w.flag_reason}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono">
                            {isEditing ? (
                              <input
                                value={editWlReg}
                                onChange={(e) => setEditWlReg(e.target.value)}
                                className="w-32 sm:w-40 px-2 py-1 rounded mct-input mct-border-primary mct-text-primary"
                              />
                            ) : (
                              <span
                                className={
                                  w.needs_reg_update ? 'text-rose-400' : 'mct-text-primary'
                                }
                              >
                                {w.reg_no}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {w.needs_reg_update ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full mct-badge-danger text-[10px]">
                                <AlertTriangle className="w-3 h-3" />
                                Fix Reg No
                              </span>
                            ) : w.claimed_by ? (
                              <span className="px-2 py-0.5 rounded-full mct-badge-primary text-[10px]">
                                Registered
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full mct-badge-muted text-[10px]">
                                Whitelisted
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => handleSaveWlEdit(w.id)}
                                  className="p-1 rounded mct-btn-primary"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setEditingWlId(null)}
                                  className="p-1 rounded mct-btn-ghost"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setEditingWlId(w.id);
                                  setEditWlReg(w.reg_no);
                                  setEditWlName(w.full_name);
                                }}
                                className="text-slate-400 hover:text-white cursor-pointer"
                                title="Edit Student Record"
                              >
                                <Edit3 className="w-3.5 h-3.5 inline" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2B: PAYMENTS & TEXTBOOKS VERIFICATION */}
        {tab === 'payments' && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Payments...</div>}>
            <StaffPaymentsPanel
              portal={portal}
              isSuperAdmin={isSuperAdmin}
              staffLabel={staffDisplayLabel}
              items={state.paymentItems || []}
              submissions={state.paymentSubmissions || []}
              runAction={runAction}
            />
          </Suspense>
        )}

        {/* TAB 4: REQUESTS & EMERGENCY DEVICE UNBIND */}
        {tab === 'requests' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Profile Change Requests */}
            <div className="rounded-2xl mct-surface p-5 space-y-3">
              <h2 className="text-sm font-bold text-white">Student Profile Update Requests</h2>
              {state.changeRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No profile change requests submitted yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {state.changeRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-3.5 rounded-xl mct-inset space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {req.full_name} ({req.reg_no})
                        </span>
                        <span className="capitalize px-2 py-0.5 rounded mct-badge-muted text-[10px]">
                          {req.request_type.replace('_', ' ')}
                        </span>
                      </div>
                      {req.requested_value && (
                        <div className="mct-text-primary font-mono">
                          New Value: {req.requested_value}
                        </div>
                      )}
                      <p className="text-slate-400">Reason: {req.reason}</p>
                      {req.status === 'pending' ? (
                        <div className="grid grid-cols-2 sm:flex gap-2 pt-1">
                          <button
                            onClick={() => handleReviewRequest(req.id, true)}
                            className="px-3 py-2 sm:py-1.5 rounded-lg mct-btn-primary font-semibold text-center"
                          >
                            <span className="sm:hidden">Approve</span>
                            <span className="hidden sm:inline">Approve (Keep Device Lock)</span>
                          </button>
                          <button
                            onClick={() => handleReviewRequest(req.id, false)}
                            className="px-3 py-2 sm:py-1.5 rounded-lg mct-btn-danger font-semibold text-center"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500 capitalize">
                          Status: {req.status}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bound Devices & Emergency Unbind (CR sees students; Super Admin sees CR + students) */}
            <div className="rounded-2xl mct-surface p-5 space-y-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 mct-text-primary" />
                {isSuperAdmin
                  ? 'Authenticated Course Rep & Student Devices'
                  : 'Authenticated Student Devices & Emergency Reset'}
              </h2>
              <div className="space-y-2.5">
                {state.users
                  .filter((u) =>
                    isSuperAdmin ? u.role === 'cr' || u.role === 'student' : u.role === 'student'
                  )
                  .map((stu) => {
                    const lock = isUserLockedOut(stu);
                    const isCrRow = stu.role === 'cr';
                    return (
                      <div
                        key={stu.id}
                        className="p-3.5 rounded-xl mct-inset flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-white truncate flex items-center gap-2">
                            <span className="truncate">{stu.full_name}</span>
                            {isCrRow && (
                              <span className="px-1.5 py-0.5 rounded mct-badge-primary text-[10px] font-mono uppercase shrink-0">
                                Course Rep
                              </span>
                            )}
                          </div>
                          <div className="text-slate-300 font-mono text-[11px] truncate">
                            {isCrRow ? 'Course Rep' : stu.reg_no} • {stu.email}
                          </div>
                          <div className="mct-text-primary text-[11px] break-words">
                            Device: <strong>{stu.device_label || 'Not bound yet (locks on 1st login)'}</strong>
                          </div>
                          {stu.device_fingerprint && (
                            <div className="text-slate-400 font-mono text-[10px] truncate">
                              Device ID: DEV-{stu.device_fingerprint.slice(0, 8).toUpperCase()}
                              {stu.bound_ip ? ` • IP: ${stu.bound_ip}` : ''}
                            </div>
                          )}
                          {lock.locked && (
                            <div className="text-rose-400 text-[11px] font-medium mt-0.5">
                              Locked ({lock.remainingText} left)
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => handleUnbindDevice(stu)}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 rounded-lg mct-btn-tinted font-semibold shrink-0"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Reset Device
                        </button>
                      </div>
                    );
                  })}
                {state.users.filter((u) =>
                  isSuperAdmin ? u.role === 'cr' || u.role === 'student' : u.role === 'student'
                ).length === 0 && (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No devices authenticated yet.
                  </p>
                )}
              </div>

              {/* Recent Device Authentication Feed (visible to both MCT CR and MCT AD) */}
              {state.securityEvents.some((e) => e.event_type === 'device_authenticated') && (
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Recent Device Authentications
                  </h3>
                  {state.securityEvents
                    .filter((e) => e.event_type === 'device_authenticated')
                    .slice(0, 8)
                    .map((ev) => (
                      <div
                        key={ev.id}
                        className="p-2.5 rounded-lg mct-inset text-[11px] text-slate-300 flex items-start justify-between gap-2"
                      >
                        <span>{ev.details}</span>
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {new Date(ev.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: ACCOUNTS (CR sees Student Accounts; Primary Admin sees + Add Staff & all roles) */}
        {tab === 'accounts' && canSeeTab('accounts') && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Accounts...</div>}>
            <AdminAccountsPanel
              currentUserId={user.id}
              isPrimarySuperAdmin={isPrimarySuperAdmin}
              isCourseRep={!isSuperAdmin}
              users={state.users}
              nowTick={nowTick}
              onUnbindDevice={(u) => void handleUnbindDevice(u)}
              onDeleteAccount={(u) => void handleDeleteUserAccount(u)}
              runAction={runAction}
            />
          </Suspense>
        )}

        {/* TAB 6: AUDIT LOG (DEDICATED — 50 PER PAGE + DELETE TO TRASH) */}
        {tab === 'audit' && isSuperAdmin && canSeeTab('audit') && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Audit Log...</div>}>
            <AdminAuditLogPanel
              events={state.securityEvents}
              runAction={runAction}
            />
          </Suspense>
        )}

        {/* TAB 7: SYSTEM CONTROL (LOCKDOWN & GEOFENCE SETTINGS) */}
        {tab === 'admin' && isSuperAdmin && canSeeTab('admin') && (
          <div className="space-y-5">
            {/* Student Portal Lockdown & Maintenance Shutdown Command Center */}
            <Suspense fallback={<div className="py-8 text-center text-xs text-slate-400">Loading Lockdown Controls...</div>}>
              <AdminLockdownPanel
                settings={state.settings}
                activeLectureCount={state.lectures.filter((l) => l.is_active).length}
                securityEvents={state.securityEvents}
                runAction={runAction}
              />
            </Suspense>

            {/* System Settings */}
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl mct-surface p-5 space-y-3.5 max-w-2xl"
            >
              <h2 className="text-sm font-bold text-white">
                MCT Geofence &amp; Anti-Proxy Settings
              </h2>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">Default Lecture Venue</label>
                <input
                  value={defaultVenue}
                  onChange={(e) => setDefaultVenue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl mct-input text-xs"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div className="min-w-0">
                  <label className="text-[11px] text-slate-400">Default Lat</label>
                  <input
                    value={defaultLat}
                    onChange={(e) => setDefaultLat(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs font-mono"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-[11px] text-slate-400">Default Lng</label>
                  <input
                    value={defaultLng}
                    onChange={(e) => setDefaultLng(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded-xl mct-input text-xs font-mono"
                  />
                </div>
                <div className="min-w-0 col-span-2 sm:col-span-1">
                  <label className="text-[11px] text-slate-400">Radius (m)</label>
                  <input
                    type="number"
                    value={defaultRadius}
                    onChange={(e) => setDefaultRadius(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl mct-input text-xs font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">
                  Anti-Proxy Lockout Duration (Hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={48}
                  value={lockoutHours}
                  onChange={(e) => setLockoutHours(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl mct-input text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl mct-btn-primary text-xs font-semibold"
              >
                Save System Settings
              </button>
            </form>
          </div>
        )}

        {/* TAB 8: BACKUP & RECOVERY (PRIMARY SUPER ADMIN) */}
        {tab === 'backup' && isPrimarySuperAdmin && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Backup Center...</div>}>
            <AdminBackupPanel
              portal={portal}
              isPrimarySuperAdmin={isPrimarySuperAdmin}
              settings={state.settings}
              backupLogs={state.backupLogs || []}
              counts={{
                whitelist: state.whitelist.length,
                users: state.users.length,
                savedVenues: (state.savedVenues || []).length,
                lectures: state.lectures.length,
                attendance: state.attendance.length,
                payments: (state.paymentSubmissions || []).length,
                requests: state.changeRequests.length,
                auditLogs: state.securityEvents.length,
                trash: (state.trash || []).length,
              }}
              runAction={runAction}
            />
          </Suspense>
        )}

        {/* TAB 9 (ALWAYS LAST): TRASH BIN — RESTORE OR PERMANENTLY DELETE */}
        {tab === 'trash' && isSuperAdmin && canSeeTab('trash') && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Loading Trash Bin...</div>}>
            <AdminTrashPanel
              items={state.trash || []}
              runAction={runAction}
            />
          </Suspense>
        )}
      </div>

      {/* Edit Lecture & Precision Geofence Modal */}
      {editingLecture && (
        <EditLectureModal
          lecture={editingLecture}
          savedVenues={state.savedVenues || []}
          onClose={() => setEditingLecture(null)}
          onSave={handleSaveEditedLecture}
          onSaveVenue={handleSaveVenue}
          onDeleteVenue={handleDeleteVenue}
          onInstantRadiusUpdate={handleInstantRadiusUpdate}
          onCaptureFeedback={(msg, isWarning) =>
            notify(msg, isWarning ? 'alert' : 'success')
          }
        />
      )}

      {/* Live Online Students & Last Seen Modal (5-Minute Real-Time Window) */}
      {showPresenceModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl mct-surface p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                    style={{ backgroundColor: 'var(--mct-primary-text)' }}
                  />
                  Live Student Activity ({onlineStudents.length} Online)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tracks students active within the last 5 minutes and shows exact last-seen times.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPresenceModal(false)}
                className="p-1.5 rounded-lg mct-btn-ghost shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {studentPresenceList.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No registered student accounts yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {studentPresenceList.map(({ user: stu, presence }) => (
                  <div
                    key={stu.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                      presence.isOnline ? 'mct-bg-primary-soft mct-border-primary' : 'mct-inset'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{stu.full_name}</div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {stu.reg_no || stu.email}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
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
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
