import { ESUT_MCT_WHITELIST } from '../data/whitelistSeed';
import { pushCloudState } from './cloudSync';
import {
  generateSessionPin,
  generateSessionToken,
  getDeviceFingerprint,
  normalizeRegNo,
} from './fingerprint';
import { ESUT_DEFAULT_COORDS } from './geo';
import { isSupabaseConfigured, SUPER_ADMIN_EMAIL, supabase } from './supabase';
import type {
  AttendanceRecord,
  ChangeRequestType,
  Lecture,
  OfflinePendingCheckIn,
  ProfileChangeRequest,
  SecurityEvent,
  SystemSettings,
  UserProfile,
  UserRole,
  WhitelistStudent,
} from '../types';

const STORAGE_KEY = 'mct_as_state_v1';
const OFFLINE_QUEUE_KEY = 'mct_as_offline_queue_v1';
const SESSION_KEY = 'mct_as_current_user_id_v1';

export interface AppState {
  whitelist: WhitelistStudent[];
  users: UserProfile[];
  lectures: Lecture[];
  attendance: AttendanceRecord[];
  changeRequests: ProfileChangeRequest[];
  securityEvents: SecurityEvent[];
  settings: SystemSettings;
}

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function createInitialState(): AppState {
  const today = todayIso();
  const whitelist: WhitelistStudent[] = ESUT_MCT_WHITELIST.map((item) => ({
    id: `wl-${item.sn}`,
    sn: item.sn,
    reg_no: item.reg_no,
    full_name: item.full_name,
    moa: item.moa,
    sex: item.sex,
    lga: item.lga,
    state_of_origin: item.state_of_origin,
    nationality: item.nationality,
    needs_reg_update: item.needs_reg_update,
    flag_reason: item.flag_reason,
    claimed_by: item.reg_no === '2025030227489' ? 'usr-super-admin' : null,
  }));

  const users: UserProfile[] = [
    {
      id: 'usr-super-admin',
      reg_no: '2025030227489',
      full_name: 'Nwajiaku Wisdom Chikamso',
      email: SUPER_ADMIN_EMAIL,
      phone: '',
      role: 'super_admin',
      email_verified: true,
      device_fingerprint: null,
      device_label: null,
      locked_until: null,
      password_hash: 'admin1234',
      created_at: new Date().toISOString(),
    },
    {
      id: 'usr-cr-demo',
      reg_no: '2025030229444',
      full_name: 'Adekunle Oluwatobi Great (Course Rep)',
      email: 'cr.mct@esut.edu.ng',
      phone: '08000000001',
      role: 'cr',
      email_verified: true,
      device_fingerprint: null,
      device_label: null,
      locked_until: null,
      password_hash: 'cr1234',
      created_at: new Date().toISOString(),
    },
  ];

  const lectures: Lecture[] = [
    {
      id: 'lec-mct-101',
      course_code: 'MCT 101',
      course_title: 'Introduction to Mechatronics Engineering',
      lecturer_name: 'Engr. Dr. O. Nwosu',
      venue_name: ESUT_DEFAULT_COORDS.venue,
      lecture_date: today,
      start_time: '08:00',
      end_time: '10:00',
      is_active: true,
      session_token: generateSessionToken(),
      session_pin: '482910',
      opened_at: new Date().toISOString(),
      closed_at: null,
      gps_lat: ESUT_DEFAULT_COORDS.lat,
      gps_lng: ESUT_DEFAULT_COORDS.lng,
      geofence_radius_m: ESUT_DEFAULT_COORDS.radius_m,
      created_by: 'usr-cr-demo',
      created_at: new Date().toISOString(),
    },
    {
      id: 'lec-eng-102',
      course_code: 'GET 102',
      course_title: 'Engineering Graphics & Solid Modelling',
      lecturer_name: 'Engr. C. Eze',
      venue_name: 'ESUT Engineering Drawing Studio',
      lecture_date: today,
      start_time: '11:00',
      end_time: '13:00',
      is_active: false,
      session_token: null,
      session_pin: null,
      opened_at: null,
      closed_at: null,
      gps_lat: ESUT_DEFAULT_COORDS.lat,
      gps_lng: ESUT_DEFAULT_COORDS.lng,
      geofence_radius_m: ESUT_DEFAULT_COORDS.radius_m,
      created_by: 'usr-cr-demo',
      created_at: new Date().toISOString(),
    },
    {
      id: 'lec-mth-101',
      course_code: 'MTH 101',
      course_title: 'Elementary Mathematics I (Algebra & Trigonometry)',
      lecturer_name: 'Prof. E. Okafor',
      venue_name: 'ESUT Faculty of Engineering Auditorium',
      lecture_date: today,
      start_time: '14:00',
      end_time: '16:00',
      is_active: false,
      session_token: null,
      session_pin: null,
      opened_at: null,
      closed_at: null,
      gps_lat: ESUT_DEFAULT_COORDS.lat,
      gps_lng: ESUT_DEFAULT_COORDS.lng,
      geofence_radius_m: ESUT_DEFAULT_COORDS.radius_m,
      created_by: 'usr-cr-demo',
      created_at: new Date().toISOString(),
    },
  ];

  return {
    whitelist,
    users,
    lectures,
    attendance: [],
    changeRequests: [],
    securityEvents: [],
    settings: {
      super_admin_email: SUPER_ADMIN_EMAIL,
      default_lat: ESUT_DEFAULT_COORDS.lat,
      default_lng: ESUT_DEFAULT_COORDS.lng,
      default_radius_m: ESUT_DEFAULT_COORDS.radius_m,
      default_venue: ESUT_DEFAULT_COORDS.venue,
      lockout_hours: 6,
      payment_gate_enabled: false,
    },
  };
}

export function loadLocalState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed.whitelist || parsed.whitelist.length === 0) {
      const initial = createInitialState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

export function saveLocalState(state: AppState, syncToCloud = true): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  if (syncToCloud && (typeof navigator === 'undefined' || navigator.onLine)) {
    void pushCloudState(state);
  }
}

export function loadOfflineQueue(): OfflinePendingCheckIn[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflinePendingCheckIn[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflinePendingCheckIn[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore
  }
}

export type PortalKind = 'student' | 'cr' | 'super_admin';

export function getSavedSessionUserId(portal: PortalKind = 'student'): string | null {
  try {
    return localStorage.getItem(`${SESSION_KEY}_${portal}`);
  } catch {
    return null;
  }
}

export function setSavedSessionUserId(
  userId: string | null,
  portal: PortalKind = 'student'
): void {
  try {
    const key = `${SESSION_KEY}_${portal}`;
    if (userId) localStorage.setItem(key, userId);
    else localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function isUserLockedOut(user: UserProfile): { locked: boolean; remainingText: string } {
  if (!user.locked_until) return { locked: false, remainingText: '' };
  const until = new Date(user.locked_until).getTime();
  const diff = until - Date.now();
  if (diff <= 0) return { locked: false, remainingText: '' };
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.ceil((diff % (1000 * 60 * 60)) / (1000 * 60));
  return {
    locked: true,
    remainingText: `${hours}h ${mins}m`,
  };
}

/**
 * Checks if a name reasonably matches the official whitelist name
 * (allows minor order swaps / partial middle name while blocking fake names)
 */
export function namesRoughlyMatch(inputName: string, officialName: string): boolean {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);
  const inputTokens = clean(inputName);
  const officialTokens = clean(officialName);
  if (inputTokens.length < 2) return false;
  const matches = inputTokens.filter((t) =>
    officialTokens.some((o) => o === t || o.startsWith(t) || t.startsWith(o))
  );
  return matches.length >= Math.min(2, officialTokens.length);
}

/**
 * Core Auth & Strict Device Locking (Anti-Proxy) Engine
 * - Enforces 1 physical device <-> 1 student account.
 * - If a student attempts to log into a SECOND account on a device already bound to another student:
 *   1. Rejects the login immediately
 *   2. Logs out all sessions on this device
 *   3. Imposes a 6-hour lockout on the original bound student account (tied to their Account ID in DB)
 *   4. Logs a SecurityEvent for the CR & Super Admin
 */
export async function authenticateWithDeviceLock(
  state: AppState,
  emailInput: string,
  passwordInput: string,
  portal: PortalKind = 'student'
): Promise<{
  ok: boolean;
  user?: UserProfile;
  error?: string;
  lockoutTriggered?: boolean;
  nextState: AppState;
}> {
  const email = emailInput.trim().toLowerCase();
  const fp = await getDeviceFingerprint();
  let nextState = { ...state };

  const targetUser = nextState.users.find((u) => u.email.toLowerCase() === email);
  if (!targetUser) {
    return { ok: false, error: 'No account found with this email address.', nextState };
  }

  if (!isSupabaseConfigured && targetUser.password_hash !== passwordInput) {
    return { ok: false, error: 'Incorrect password. Please try again.', nextState };
  }

  // Enforce strict portal role separation (MCT AS vs MCT CR vs MCT AD)
  if (portal === 'student' && targetUser.role !== 'student') {
    return {
      ok: false,
      error:
        targetUser.role === 'cr'
          ? 'This is the Student Portal (MCT AS). Course Reps must sign in on MCT CR.'
          : 'This is the Student Portal (MCT AS). Super Admins must sign in on MCT AD.',
      nextState,
    };
  }
  if (portal === 'cr' && targetUser.role !== 'cr') {
    return {
      ok: false,
      error: 'Access denied. MCT CR is restricted to authorized Course Reps only.',
      nextState,
    };
  }
  if (portal === 'super_admin' && targetUser.role !== 'super_admin') {
    return {
      ok: false,
      error: 'Access denied. MCT AD is restricted to the Super Admin only.',
      nextState,
    };
  }

  // Check if target account is currently under a 6-hour lockout
  const lockCheck = isUserLockedOut(targetUser);
  if (lockCheck.locked) {
    return {
      ok: false,
      error: `Account locked for ${lockCheck.remainingText} due to anti-proxy policy (${targetUser.lock_reason || 'Multiple account attempt'}). Contact your Course Rep or Super Admin if this was an emergency.`,
      nextState,
    };
  }

  // Staff (Super Admin / CR) are not blocked by student anti-proxy locking,
  // but students strictly obey 1-device-1-account.
  if (targetUser.role === 'student') {
    // Case A: This physical device is already bound to a DIFFERENT student account!
    const existingDeviceOwner = nextState.users.find(
      (u) =>
        u.role === 'student' &&
        u.device_fingerprint === fp.hash &&
        u.id !== targetUser.id
    );

    if (existingDeviceOwner) {
      const lockoutUntil = new Date(
        Date.now() + nextState.settings.lockout_hours * 60 * 60 * 1000
      ).toISOString();

      // Lock the original device owner for 6 hours & log out all accounts on this device
      nextState = {
        ...nextState,
        users: nextState.users.map((u) =>
          u.id === existingDeviceOwner.id
            ? {
                ...u,
                locked_until: lockoutUntil,
                lock_reason: `Attempted login to second account (${targetUser.email}) on this device`,
              }
            : u
        ),
        securityEvents: [
          {
            id: `sec-${Date.now()}`,
            fingerprint: fp.shortId,
            owner_user_id: existingDeviceOwner.id,
            owner_name: existingDeviceOwner.full_name,
            attempted_email: targetUser.email,
            event_type: 'second_account_attempt',
            lockout_until: lockoutUntil,
            details: `Blocked proxy login from ${fp.label}. Original account (${existingDeviceOwner.reg_no}) locked for ${nextState.settings.lockout_hours} hours.`,
            created_at: new Date().toISOString(),
          },
          ...nextState.securityEvents,
        ],
      };

      setSavedSessionUserId(null);
      saveLocalState(nextState);

      return {
        ok: false,
        lockoutTriggered: true,
        error: `ANTI-PROXY VIOLATION: This device is already bound to another student account. Login rejected, all sessions logged out, and the original account has been locked for ${nextState.settings.lockout_hours} hours.`,
        nextState,
      };
    }

    // Case B: Target student is already bound to a DIFFERENT phone!
    if (targetUser.device_fingerprint && targetUser.device_fingerprint !== fp.hash) {
      nextState = {
        ...nextState,
        securityEvents: [
          {
            id: `sec-${Date.now()}`,
            fingerprint: fp.shortId,
            owner_user_id: targetUser.id,
            owner_name: targetUser.full_name,
            attempted_email: targetUser.email,
            event_type: 'device_mismatch',
            details: `Student tried signing in from an unrecognized device (${fp.label}) instead of bound device (${targetUser.device_label || 'Registered Phone'}).`,
            created_at: new Date().toISOString(),
          },
          ...nextState.securityEvents,
        ],
      };
      saveLocalState(nextState);
      return {
        ok: false,
        error: `This account is strictly locked to your original registered phone (${targetUser.device_label || 'Registered Device'}). If your phone was lost or damaged, ask your Course Rep or Super Admin for an Emergency Device Reset.`,
        nextState,
      };
    }

    // Case C: First login on device — bind device fingerprint permanently
    if (!targetUser.device_fingerprint) {
      nextState = {
        ...nextState,
        users: nextState.users.map((u) =>
          u.id === targetUser.id
            ? { ...u, device_fingerprint: fp.hash, device_label: fp.label }
            : u
        ),
      };
    }
  }

  const updatedUser = nextState.users.find((u) => u.id === targetUser.id)!;
  setSavedSessionUserId(updatedUser.id, portal);
  saveLocalState(nextState);

  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signInWithPassword({ email, password: passwordInput });
  }

  return { ok: true, user: updatedUser, nextState };
}

export async function registerStudentAccount(
  state: AppState,
  params: {
    regNo: string;
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }
): Promise<{
  ok: boolean;
  otpCode?: string;
  pendingUserId?: string;
  matchedWhitelist?: WhitelistStudent;
  error?: string;
  nextState: AppState;
}> {
  const normInput = normalizeRegNo(params.regNo);
  const email = params.email.trim().toLowerCase();

  if (!normInput || normInput.length < 10) {
    return {
      ok: false,
      error: 'Enter your complete ESUT Registration Number (e.g., 2025030227489). If yours is incomplete on the class list, ask your Course Rep to update it.',
      nextState: state,
    };
  }

  // 1. Master Whitelist Gate
  const wl = state.whitelist.find((w) => normalizeRegNo(w.reg_no) === normInput);
  if (!wl) {
    return {
      ok: false,
      error: 'Registration Number not found in the ESUT MCT Master Whitelist. Contact your Course Rep to add you.',
      nextState: state,
    };
  }

  if (wl.needs_reg_update) {
    return {
      ok: false,
      error: `Your whitelist entry is flagged (${wl.flag_reason}). Please ask the Course Rep to update your Registration Number first.`,
      nextState: state,
    };
  }

  if (wl.claimed_by) {
    return {
      ok: false,
      error: 'This Registration Number has already been claimed by an existing account. Please sign in instead.',
      nextState: state,
    };
  }

  if (!namesRoughlyMatch(params.fullName, wl.full_name)) {
    return {
      ok: false,
      error: `Full Name does not match the departmental record for ${wl.reg_no}. Please enter your official name as registered with MCT.`,
      nextState: state,
    };
  }

  if (state.users.some((u) => u.email.toLowerCase() === email)) {
    return {
      ok: false,
      error: 'This email address is already registered to another student.',
      nextState: state,
    };
  }

  // 2. Check Anti-Proxy Device Binding before allowing new account creation on this phone
  const fp = await getDeviceFingerprint();
  const deviceOwner = state.users.find(
    (u) => u.role === 'student' && u.device_fingerprint === fp.hash
  );
  if (deviceOwner) {
    const lockoutUntil = new Date(
      Date.now() + state.settings.lockout_hours * 60 * 60 * 1000
    ).toISOString();
    const lockedState: AppState = {
      ...state,
      users: state.users.map((u) =>
        u.id === deviceOwner.id
          ? {
              ...u,
              locked_until: lockoutUntil,
              lock_reason: `Attempted to register a second account (${wl.reg_no}) on this device`,
            }
          : u
      ),
      securityEvents: [
        {
          id: `sec-${Date.now()}`,
          fingerprint: fp.shortId,
          owner_user_id: deviceOwner.id,
          owner_name: deviceOwner.full_name,
          attempted_email: email,
          event_type: 'second_account_attempt',
          lockout_until: lockoutUntil,
          details: `Blocked second account sign-up (${wl.reg_no}) on bound device ${fp.label}. Original account locked for ${state.settings.lockout_hours} hours.`,
          created_at: new Date().toISOString(),
        },
        ...state.securityEvents,
      ],
    };
    setSavedSessionUserId(null);
    saveLocalState(lockedState);
    return {
      ok: false,
      error: `ANTI-PROXY VIOLATION: This phone is already bound to another student account. Registration blocked and the original account has been locked for ${state.settings.lockout_hours} hours.`,
      nextState: lockedState,
    };
  }

  // 3. Create unverified account & generate 6-digit email OTP
  const newUserId = `usr-${Date.now()}`;
  const isSuper = email === SUPER_ADMIN_EMAIL;
  const newUser: UserProfile = {
    id: newUserId,
    reg_no: wl.reg_no,
    full_name: wl.full_name,
    email,
    phone: params.phone.trim(),
    role: isSuper ? 'super_admin' : 'student',
    email_verified: false,
    device_fingerprint: fp.hash,
    device_label: fp.label,
    locked_until: null,
    password_hash: params.password,
    created_at: new Date().toISOString(),
  };

  const nextState: AppState = {
    ...state,
    users: [...state.users, newUser],
    whitelist: state.whitelist.map((w) =>
      w.id === wl.id ? { ...w, claimed_by: newUserId } : w
    ),
  };
  saveLocalState(nextState);

  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signUp({
      email,
      password: params.password,
      options: {
        data: { reg_no: wl.reg_no, full_name: wl.full_name, phone: params.phone.trim() },
      },
    });
  }

  const otpCode = generateSessionPin();
  return {
    ok: true,
    otpCode,
    pendingUserId: newUserId,
    matchedWhitelist: wl,
    nextState,
  };
}

export function createLectureObject(
  input: {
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
  },
  createdBy: string
): Lecture {
  return {
    id: `lec-${Date.now()}`,
    ...input,
    is_active: false,
    session_token: null,
    session_pin: null,
    opened_at: null,
    closed_at: null,
    created_by: createdBy,
    created_at: new Date().toISOString(),
  };
}

export function toggleLectureWindow(lecture: Lecture, turnOn: boolean): Lecture {
  if (turnOn) {
    return {
      ...lecture,
      is_active: true,
      session_token: generateSessionToken(),
      session_pin: generateSessionPin(),
      opened_at: new Date().toISOString(),
      closed_at: null,
    };
  }
  return {
    ...lecture,
    is_active: false,
    closed_at: new Date().toISOString(),
  };
}

export function createChangeRequestObject(
  student: UserProfile,
  request_type: ChangeRequestType,
  requested_value: string,
  reason: string
): ProfileChangeRequest {
  return {
    id: `req-${Date.now()}`,
    student_id: student.id,
    reg_no: student.reg_no || 'N/A',
    full_name: student.full_name,
    request_type,
    requested_value,
    reason,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
}

export function updateUserRole(
  state: AppState,
  userId: string,
  role: UserRole
): AppState {
  const nextState: AppState = {
    ...state,
    users: state.users.map((u) => (u.id === userId ? { ...u, role } : u)),
  };
  saveLocalState(nextState);
  return nextState;
}
