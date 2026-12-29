import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Crosshair,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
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
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  enableSoundAndNotifications,
  isNotificationsSetupDone,
  isSoundEnabled,
  playSystemSound,
  sendLiveNotification,
  setSoundEnabled,
  type SystemSoundType,
} from '../lib/sound';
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
import { captureCurrentPosition } from '../lib/geo';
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
import { AdminLockdownPanel } from './AdminLockdownPanel';
import { StaffPaymentsPanel } from './StaffPaymentsPanel';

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

type StaffTab = 'schedule' | 'attendance' | 'payments' | 'whitelist' | 'requests' | 'admin';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const StaffDashboard: React.FC<StaffDashboardProps> = ({
  portal,
  user,
  state,
  onRefresh,
  onLogout,
}) => {
  const isSuperAdmin = user.role === 'super_admin';
  const appShortName = isSuperAdmin ? 'MCT AD' : 'MCT CR';
  const staffDisplayLabel = isSuperAdmin ? 'Admin (MCT AD)' : `${user.full_name} (${appShortName})`;
  const [tab, setTab] = useState<StaffTab>('schedule');
  const [toast, setToast] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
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

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSystemSound('notify');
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
    setSoundOn(true);
    setNotifySetupDone(true);
    setToast(`Live sound & notifications enabled for ${appShortName}!`);
    setTimeout(() => setToast(null), 4000);
  };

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
  const [gpsLoading, setGpsLoading] = useState(false);

  // --- Attendance Tab State ---
  const [selectedLectureId, setSelectedLectureId] = useState<string>(
    state.lectures[0]?.id || ''
  );
  const [exportDate, setExportDate] = useState(todayIso());
  const [manualSearch, setManualSearch] = useState('');
  const [manualNote, setManualNote] = useState('Forgot phone / No device');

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
  const handleGrabCurrentGps = async () => {
    setGpsLoading(true);
    try {
      const fix = await captureCurrentPosition();
      setGpsLat(fix.lat.toFixed(6));
      setGpsLng(fix.lng.toFixed(6));
      notify(`Captured GPS (${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}) ±${fix.accuracy}m`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to read GPS', 'alert');
    } finally {
      setGpsLoading(false);
    }
  };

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
          geofence_radius_m: parseInt(radiusM, 10) || state.settings.default_radius_m,
        },
      },
      `Scheduled ${code} for ${lectureDate}.`
    );
    if (res?.id) setSelectedLectureId(String(res.id));
    setCourseCode('');
    setCourseTitle('');
    setLecturerName('');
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
      const fix = await captureCurrentPosition();
      await runAction(
        {
          action: 'update_lecture_gps',
          lecture_id: lec.id,
          gps_lat: fix.lat,
          gps_lng: fix.lng,
        },
        `Updated ${lec.course_code} GPS to your current venue coordinates.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update GPS.', 'alert');
    }
  };

  const handleDeleteLecture = async (lectureId: string) => {
    if (!isSuperAdmin) return;
    await runAction(
      { action: 'delete_lecture', lecture_id: lectureId },
      'Lecture and its attendance records deleted.',
      'alert'
    );
  };

  const handleManualOverride = async (student: WhitelistStudent) => {
    if (!selectedLectureId) return;
    await runAction(
      {
        action: 'manual_attendance',
        lecture_id: selectedLectureId,
        student_id: student.id,
        reg_no: student.reg_no,
        full_name: student.full_name,
        notes: manualNote.trim() || 'Manual override by CR/Admin',
      },
      `Manually marked ${student.full_name} present.`
    );
  };

  const handleDeleteAttendance = async (recordId: string) => {
    if (!isSuperAdmin) return;
    await runAction(
      { action: 'delete_attendance', record_id: recordId },
      'Attendance record deleted.',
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
    if (!isSuperAdmin || targetUser.id === user.id) return;
    await runAction(
      { action: 'delete_user', user_id: targetUser.id },
      `Deleted account for ${targetUser.full_name}.`,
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
  const selectedLecture = state.lectures.find((l) => l.id === selectedLectureId) || null;
  const selectedLectureRecords = useMemo(
    () => state.attendance.filter((a) => a.lecture_id === selectedLectureId),
    [state.attendance, selectedLectureId]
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
          w.full_name.toLowerCase().includes(q) || w.reg_no.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [state.whitelist, manualSearch]);

  const pendingReqCount = state.changeRequests.filter((r) => r.status === 'pending').length;
  const pendingPayCount = (state.paymentSubmissions || []).filter(
    (s) => s.status === 'pending' || s.status === 'under_review'
  ).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-12">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur-md border-b border-slate-800 px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                isSuperAdmin
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                  : 'bg-sky-500/15 border-sky-500/30 text-sky-400'
              }`}
            >
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">
                  {isSuperAdmin ? 'MCT AD — Super Admin' : 'MCT CR — Course Rep'}
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                    isSuperAdmin
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                  }`}
                >
                  {isSuperAdmin ? 'MCT AD' : 'MCT CR'}
                </span>
              </div>
              <p className="text-xs text-slate-400">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              title={soundOn ? 'System sounds ON (click to mute)' : 'System sounds muted (click to enable)'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition ${
                soundOn
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800'
              }`}
            >
              {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{soundOn ? 'Sound On' : 'Muted'}</span>
            </button>

            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl bg-emerald-600 text-white text-xs font-medium shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-4 py-5 space-y-5">
        {/* Global Live Student Portal Lockdown Status Banner (Actionable for Admin, Informative for CR) */}
        {state.settings.student_portal_locked && (
          <div className="rounded-2xl bg-rose-950/50 border border-rose-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0 mt-0.5">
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
                  <p className="text-[11px] text-amber-300">
                    Scheduled auto-unlock:{' '}
                    {new Date(state.settings.student_lockdown_until).toLocaleString()}
                  </p>
                )}
              </div>
            </div>
            {isSuperAdmin && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('admin')}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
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
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold transition ${
                    isSuperAdmin
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-sky-600 hover:bg-sky-500'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  Install {appShortName} App
                </button>
              )}
              {!notifySetupDone && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Enable Sound & Notifications
                </button>
              )}
            </div>
          </div>
        )}

        {/* Top Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Master Whitelist</div>
            <div className="text-2xl font-bold text-white mt-1">{state.whitelist.length}</div>
            <div className="text-[11px] text-amber-400 mt-0.5">
              {flaggedCount} flagged for reg fix
            </div>
          </div>
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Active Lectures</div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">
              {state.lectures.filter((l) => l.is_active).length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {state.lectures.length} total scheduled
            </div>
          </div>
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Total Check-Ins</div>
            <div className="text-2xl font-bold text-sky-400 mt-1">{state.attendance.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Online + Offline + Manual</div>
          </div>
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
            <div className="text-xs text-slate-400">Pending Requests</div>
            <div className="text-2xl font-bold text-amber-400 mt-1">{pendingReqCount}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {state.securityEvents.length} security events
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'schedule', label: 'Schedule & Live ON/OFF', icon: CalendarPlus },
              { id: 'attendance', label: 'Attendance & Export', icon: ClipboardList },
              {
                id: 'payments',
                label: `Payments & Textbooks (${pendingPayCount})`,
                icon: CreditCard,
              },
              { id: 'whitelist', label: `Whitelist (${state.whitelist.length})`, icon: Users },
              { id: 'requests', label: `Requests & Devices (${pendingReqCount})`, icon: Smartphone },
              ...(isSuperAdmin
                ? [{ id: 'admin' as const, label: 'Super Admin Control', icon: Settings }]
                : []),
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition border ${
                tab === id
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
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
              className="lg:col-span-5 rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3.5 h-fit"
            >
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-emerald-400" />
                Schedule New Lecture
              </h2>

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="Course Code (MCT 101)"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <input
                  type="date"
                  required
                  value={lectureDate}
                  onChange={(e) => setLectureDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>

              <input
                required
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                placeholder="Course Title (e.g. Engineering Mechanics)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={lecturerName}
                  onChange={(e) => setLecturerName(e.target.value)}
                  placeholder="Lecturer Name"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <input
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="Venue / Lecture Hall"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] text-slate-400">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
              </div>

              {/* Geofencing Coordinates */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    Geofence Coordinates
                  </span>
                  <button
                    type="button"
                    onClick={handleGrabCurrentGps}
                    disabled={gpsLoading}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
                  >
                    <Crosshair className="w-3 h-3" />
                    {gpsLoading ? 'Locating...' : 'Use My GPS'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={gpsLat}
                    onChange={(e) => setGpsLat(e.target.value)}
                    placeholder="Lat"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-white"
                  />
                  <input
                    value={gpsLng}
                    onChange={(e) => setGpsLng(e.target.value)}
                    placeholder="Lng"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-white"
                  />
                  <input
                    type="number"
                    value={radiusM}
                    onChange={(e) => setRadiusM(e.target.value)}
                    placeholder="Radius (m)"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
              >
                Add Lecture to Schedule
              </button>
            </form>

            {/* Lecture List with ON/OFF Switch */}
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-sm font-bold text-white">Scheduled Lectures & Live Window</h2>
              {state.lectures.map((lec) => {
                const count = state.attendance.filter((a) => a.lecture_id === lec.id).length;
                return (
                  <div
                    key={lec.id}
                    className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-emerald-400">
                            {lec.course_code}
                          </span>
                          <span className="text-xs text-slate-400">
                            {lec.lecture_date} • {lec.start_time}–{lec.end_time}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                            {count} present
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-white">{lec.course_title}</h3>
                        <p className="text-xs text-slate-400">
                          {lec.venue_name} • GPS: {lec.gps_lat.toFixed(4)}, {lec.gps_lng.toFixed(4)}{' '}
                          ({lec.geofence_radius_m}m)
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handleToggleLecture(lec)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                            lec.is_active
                              ? 'bg-rose-600 hover:bg-rose-500 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          {lec.is_active ? 'Turn OFF' : 'Turn ON'}
                        </button>
                        {isSuperAdmin && (
                          <button
                            onClick={() => handleDeleteLecture(lec.id)}
                            title="Delete Lecture"
                            className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {lec.is_active && lec.session_pin && (
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                        <div className="flex items-center gap-2 text-xs text-emerald-200">
                          <KeyRound className="w-4 h-4 text-emerald-400" />
                          <span>Active Class PIN (announce in hall):</span>
                          <strong className="font-mono text-base tracking-widest text-white">
                            {lec.session_pin}
                          </strong>
                        </div>
                        <button
                          onClick={() => handleUpdateLectureGps(lec)}
                          className="text-[11px] text-emerald-300 hover:underline flex items-center gap-1"
                        >
                          <Crosshair className="w-3 h-3" />
                          Update Venue GPS
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: ATTENDANCE LISTS, EXPORTS & MANUAL OVERRIDE */}
        {tab === 'attendance' && (
          <div className="space-y-5">
            {/* Per-Course Dedicated Storage Buckets */}
            {courseBuckets.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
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
                        className="text-left rounded-xl bg-slate-900 hover:bg-slate-800/80 border border-slate-800 p-3.5 transition space-y-2 cursor-pointer"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-emerald-400">
                            {c.course_code}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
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
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-200"
                              title="Export Course Storage CSV"
                            >
                              <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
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
                                  isSuperAdmin ? 'amber' : 'emerald'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300"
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
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={selectedLectureId}
                  onChange={(e) => setSelectedLectureId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {state.lectures.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.course_code} — {l.lecture_date} ({l.start_time})
                    </option>
                  ))}
                </select>
                {selectedLecture && (
                  <>
                    <button
                      onClick={() =>
                        exportLectureAttendanceCsv(selectedLecture, selectedLectureRecords)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      Lecture CSV
                    </button>
                    <button
                      onClick={() =>
                        exportLectureAttendancePdf(
                          selectedLecture,
                          selectedLectureRecords,
                          staffDisplayLabel,
                          isSuperAdmin ? 'amber' : 'emerald'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Lecture PDF
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="date"
                  value={exportDate}
                  onChange={(e) => setExportDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <button
                  onClick={() =>
                    exportDailyCombinedAttendanceCsv(exportDate, state.lectures, state.attendance)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Day PDF
                </button>
              </div>
            </div>

            {/* Manual Override Box */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-400" />
                  Manual Attendance Override (Student Without Phone)
                </h3>
                <input
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Reason note"
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300"
                />
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={manualSearch}
                  onChange={(e) => setManualSearch(e.target.value)}
                  placeholder="Search MCT students by name or Reg No to mark present..."
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              {manualCandidates.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {manualCandidates.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                    >
                      <div>
                        <div className="font-medium text-white">{s.full_name}</div>
                        <div className="font-mono text-[11px] text-slate-400">{s.reg_no}</div>
                      </div>
                      <button
                        onClick={() => handleManualOverride(s)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shrink-0"
                      >
                        Mark Present
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Attendance Records Table */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  Checked-In Students ({selectedLectureRecords.length})
                </h3>
              </div>
              {selectedLectureRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No students have checked into this lecture yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-4 py-3">Reg No</th>
                        <th className="px-4 py-3">Full Name</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Mode</th>
                        <th className="px-4 py-3">Distance</th>
                        {isSuperAdmin && <th className="px-4 py-3 text-right">Override</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {selectedLectureRecords.map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-mono text-emerald-400">{rec.reg_no}</td>
                          <td className="px-4 py-3 text-white font-medium">{rec.full_name}</td>
                          <td className="px-4 py-3 text-slate-400">
                            {new Date(rec.checked_in_at).toLocaleTimeString()}
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 capitalize">
                              {rec.mode.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-400">
                            {rec.distance_m != null ? `${rec.distance_m}m` : '—'}
                          </td>
                          {isSuperAdmin && (
                            <td className="px-4 py-3 text-right">
                              <button
                                onClick={() => handleDeleteAttendance(rec.id)}
                                className="text-rose-400 hover:text-rose-300"
                                title="Delete Attendance Record"
                              >
                                <Trash2 className="w-4 h-4 inline" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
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
                className="lg:col-span-8 rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  required
                  value={newWlReg}
                  onChange={(e) => setNewWlReg(e.target.value)}
                  placeholder="Reg No (e.g. 2025030221234)"
                  className="sm:w-48 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                />
                <input
                  required
                  value={newWlName}
                  onChange={(e) => setNewWlName(e.target.value)}
                  placeholder="Unlisted / Carryover Student Full Name"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Student
                </button>
              </form>

              <label className="lg:col-span-4 rounded-2xl bg-slate-900 border border-dashed border-slate-700 hover:border-emerald-500 p-4 flex items-center justify-center gap-2 text-xs text-slate-300 cursor-pointer transition">
                <Upload className="w-4 h-4 text-emerald-400" />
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
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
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
                    className={`px-3 py-2 rounded-xl text-xs font-medium border ${
                      wlFilter === f.id
                        ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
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
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportWhitelistRosterPdf(
                      filteredWhitelist,
                      wlFilter.toUpperCase(),
                      staffDisplayLabel,
                      isSuperAdmin ? 'amber' : 'emerald'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            </div>

            {/* Whitelist Table */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="px-4 py-3">S/N</th>
                      <th className="px-4 py-3">Full Name</th>
                      <th className="px-4 py-3">Reg No</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredWhitelist.map((w) => {
                      const isEditing = editingWlId === w.id;
                      return (
                        <tr key={w.id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-2.5 text-slate-500 font-mono">{w.sn}</td>
                          <td className="px-4 py-2.5">
                            {isEditing ? (
                              <input
                                value={editWlName}
                                onChange={(e) => setEditWlName(e.target.value)}
                                className="w-full px-2 py-1 rounded bg-slate-950 border border-emerald-500 text-white"
                              />
                            ) : (
                              <div>
                                <div className="text-white font-medium">{w.full_name}</div>
                                {w.flag_reason && (
                                  <div className="text-[10px] text-amber-400">{w.flag_reason}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono">
                            {isEditing ? (
                              <input
                                value={editWlReg}
                                onChange={(e) => setEditWlReg(e.target.value)}
                                className="w-40 px-2 py-1 rounded bg-slate-950 border border-emerald-500 text-emerald-300"
                              />
                            ) : (
                              <span
                                className={
                                  w.needs_reg_update ? 'text-amber-400' : 'text-emerald-400'
                                }
                              >
                                {w.reg_no}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {w.needs_reg_update ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px]">
                                <AlertTriangle className="w-3 h-3" />
                                Fix Reg No
                              </span>
                            ) : w.claimed_by ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px]">
                                Registered
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px]">
                                Whitelisted
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => handleSaveWlEdit(w.id)}
                                  className="p-1 rounded bg-emerald-600 text-white"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setEditingWlId(null)}
                                  className="p-1 rounded bg-slate-800 text-slate-300"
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
                                className="text-slate-400 hover:text-emerald-400"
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
          <StaffPaymentsPanel
            portal={portal}
            isSuperAdmin={isSuperAdmin}
            staffLabel={staffDisplayLabel}
            items={state.paymentItems || []}
            submissions={state.paymentSubmissions || []}
            runAction={runAction}
          />
        )}

        {/* TAB 4: REQUESTS & EMERGENCY DEVICE UNBIND */}
        {tab === 'requests' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Profile Change Requests */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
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
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {req.full_name} ({req.reg_no})
                        </span>
                        <span className="capitalize px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                          {req.request_type.replace('_', ' ')}
                        </span>
                      </div>
                      {req.requested_value && (
                        <div className="text-emerald-400 font-mono">
                          New Value: {req.requested_value}
                        </div>
                      )}
                      <p className="text-slate-400">Reason: {req.reason}</p>
                      {req.status === 'pending' ? (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => handleReviewRequest(req.id, true)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                          >
                            Approve (Keep Device Lock)
                          </button>
                          <button
                            onClick={() => handleReviewRequest(req.id, false)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white"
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
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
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
                        className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-white truncate flex items-center gap-2">
                            <span className="truncate">{stu.full_name}</span>
                            {isCrRow && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-mono uppercase shrink-0">
                                Course Rep
                              </span>
                            )}
                          </div>
                          <div className="text-slate-300 font-mono text-[11px] truncate">
                            {isCrRow ? 'MCT CR' : stu.reg_no} • {stu.email}
                          </div>
                          <div className="text-emerald-400 text-[11px]">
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
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-semibold shrink-0"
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
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Recent Device Authentications
                  </h3>
                  {state.securityEvents
                    .filter((e) => e.event_type === 'device_authenticated')
                    .slice(0, 8)
                    .map((ev) => (
                      <div
                        key={ev.id}
                        className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300 flex items-start justify-between gap-2"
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

        {/* TAB 5: SUPER ADMIN GOVERNANCE & SYSTEM SETTINGS */}
        {tab === 'admin' && isSuperAdmin && (
          <div className="space-y-5">
            {/* Student Portal Lockdown & Maintenance Shutdown Command Center */}
            <AdminLockdownPanel
              settings={state.settings}
              activeLectureCount={state.lectures.filter((l) => l.is_active).length}
              securityEvents={state.securityEvents}
              runAction={runAction}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* All Accounts & Role Management */}
              <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
                <h2 className="text-sm font-bold text-white">
                  All Accounts & Role Override ({state.users.length})
                </h2>
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {state.users.map((u) => (
                    <div
                      key={u.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{u.full_name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {u.email} • <span className="uppercase text-emerald-400">{u.role}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 truncate mt-0.5">
                          {u.role === 'super_admin'
                            ? 'Multi-Device Enabled (Admin Only)'
                            : u.device_fingerprint
                            ? `Locked to: ${u.device_label || 'Bound Phone'} (DEV-${u.device_fingerprint.slice(0, 8).toUpperCase()})`
                            : 'Unbound (locks on next sign-in)'}
                        </div>
                      </div>
                      {u.id !== user.id && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {u.role !== 'super_admin' && u.device_fingerprint && (
                            <button
                              onClick={() => handleUnbindDevice(u)}
                              title="Reset Bound Phone"
                              className="p-1.5 rounded bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <select
                            value={u.role}
                            onChange={(e) =>
                              void runAction(
                                {
                                  action: 'update_role',
                                  user_id: u.id,
                                  role: e.target.value,
                                },
                                `Updated role for ${u.full_name} to ${e.target.value}.`
                              )
                            }
                            className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-white"
                          >
                            <option value="student">Student</option>
                            <option value="cr">Course Rep</option>
                            <option value="super_admin">Super Admin</option>
                          </select>
                          <button
                            onClick={() => handleDeleteUserAccount(u)}
                            title="Delete Account"
                            className="p-1.5 rounded bg-rose-500/15 text-rose-400 hover:bg-rose-500/25"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* System Settings */}
              <form
                onSubmit={handleSaveSettings}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3.5"
              >
                <h2 className="text-sm font-bold text-white">
                  MCT Geofence & Anti-Proxy Settings
                </h2>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">Default Lecture Venue</label>
                  <input
                    value={defaultVenue}
                    onChange={(e) => setDefaultVenue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-400">Default Lat</label>
                    <input
                      value={defaultLat}
                      onChange={(e) => setDefaultLat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">Default Lng</label>
                    <input
                      value={defaultLng}
                      onChange={(e) => setDefaultLng(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">Radius (m)</label>
                    <input
                      type="number"
                      value={defaultRadius}
                      onChange={(e) => setDefaultRadius(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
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
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Save System Settings
                </button>
              </form>
            </div>

            {/* Security Events Audit Log */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                Anti-Proxy Security Audit Log ({state.securityEvents.length})
              </h2>
              {state.securityEvents.length === 0 ? (
                <p className="text-xs text-slate-500">No anti-proxy violations recorded.</p>
              ) : (
                <div className="space-y-2">
                  {state.securityEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-start justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono text-rose-400 uppercase text-[10px]">
                          {ev.event_type.replace('_', ' ')}
                        </span>
                        <p className="text-slate-200 mt-0.5">{ev.details}</p>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
