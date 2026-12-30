import { getDeviceFingerprint } from './fingerprint';
import type {
  AppNotification,
  AttendanceRecord,
  BackupLogItem,
  ChangeRequestType,
  Lecture,
  OfflinePendingCheckIn,
  PaymentItem,
  PaymentSubmission,
  PortalLockdownStatus,
  ProfileChangeRequest,
  SavedVenue,
  SecurityEvent,
  SystemSettings,
  TrashItem,
  UserProfile,
  UserRole,
  WhitelistStudent,
} from '../types';

export type PortalKind = 'student' | 'cr' | 'super_admin';

export interface AppState {
  whitelist: WhitelistStudent[];
  users: UserProfile[];
  lectures: Lecture[];
  attendance: AttendanceRecord[];
  changeRequests: ProfileChangeRequest[];
  securityEvents: SecurityEvent[];
  paymentItems: PaymentItem[];
  paymentSubmissions: PaymentSubmission[];
  trash?: TrashItem[];
  savedVenues?: SavedVenue[];
  backupLogs?: BackupLogItem[];
  notifications?: AppNotification[];
  unreadNotificationsCount?: number;
  settings: SystemSettings;
}

const API_BASE =
  (import.meta.env.VITE_MCT_API_URL as string | undefined) ||
  'https://mct.rojel-nigeria.workers.dev';

const TOKEN_PREFIX = 'mct_session_token_';
const OFFLINE_QUEUE_KEY = 'mct_as_offline_queue_v1';

export function getAuthToken(portal: PortalKind): string | null {
  try {
    return localStorage.getItem(`${TOKEN_PREFIX}${portal}`);
  } catch {
    return null;
  }
}

export function setAuthToken(portal: PortalKind, token: string | null): void {
  try {
    const key = `${TOKEN_PREFIX}${portal}`;
    if (token) localStorage.setItem(key, token);
    else localStorage.removeItem(key);
  } catch {
    // Ignore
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

export function isUserLockedOut(user: UserProfile): { locked: boolean; remainingText: string } {
  if (!user.locked_until) return { locked: false, remainingText: '' };
  const diff = new Date(user.locked_until).getTime() - Date.now();
  if (diff <= 0) return { locked: false, remainingText: '' };
  const hours = Math.floor(diff / 3600000);
  const mins = Math.ceil((diff % 3600000) / 60000);
  return { locked: true, remainingText: `${hours}h ${mins}m` };
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  portal?: PortalKind
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (portal) {
    const token = getAuthToken(portal);
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    cache: 'no-store',
    headers,
  });
  const data = (await res.json()) as T;
  return data;
}

export async function checkRegNumberRequest(
  regNo: string
): Promise<{ ok: boolean; reg_no?: string; full_name?: string; error?: string }> {
  return apiFetch('/api/auth/check-reg', {
    method: 'POST',
    body: JSON.stringify({ regNo }),
  });
}

export async function loginRequest(
  portal: PortalKind,
  email: string,
  password: string
): Promise<{ ok: boolean; token?: string; user?: UserProfile; error?: string }> {
  const fp = await getDeviceFingerprint();
  const res = await apiFetch<{ ok: boolean; token?: string; user?: UserProfile; error?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({
        portal,
        email,
        password,
        device_fingerprint: fp.hash,
        device_short_id: fp.shortId,
        device_label: fp.label,
      }),
    }
  );
  if (res.ok && res.token) {
    setAuthToken(portal, res.token);
  }
  return res;
}

export async function signupRequest(params: {
  regNo: string;
  fullName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{
  ok: boolean;
  pendingUserId?: string;
  matchedName?: string;
  matchedRegNo?: string;
  expiresAt?: string;
  otpExpiresInSeconds?: number;
  otpPreview?: never;
  error?: string;
}> {
  const fp = await getDeviceFingerprint();
  return apiFetch('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      ...params,
      device_fingerprint: fp.hash,
      device_short_id: fp.shortId,
      device_label: fp.label,
    }),
  });
}

export async function resendOtpRequest(userId: string): Promise<{
  ok: boolean;
  expiresAt?: string;
  otpExpiresInSeconds?: number;
  otpPreview?: never;
  error?: string;
}> {
  return apiFetch('/api/auth/resend-otp', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}

export async function verifyOtpRequest(
  userId: string,
  otpCode: string
): Promise<{ ok: boolean; token?: string; user?: UserProfile; expired?: boolean; error?: string }> {
  const fp = await getDeviceFingerprint();
  const res = await apiFetch<{
    ok: boolean;
    token?: string;
    user?: UserProfile;
    expired?: boolean;
    error?: string;
  }>('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({
      userId,
      otpCode,
      device_fingerprint: fp.hash,
      device_short_id: fp.shortId,
      device_label: fp.label,
    }),
  });
  if (res.ok && res.token) {
    setAuthToken('student', res.token);
  }
  return res;
}

export async function fetchPortalLockdownStatus(): Promise<{
  ok: boolean;
  status?: PortalLockdownStatus;
}> {
  try {
    const res = await apiFetch<{
      ok: boolean;
      student_portal_locked?: boolean;
      student_lockdown_message?: string;
      student_lockdown_until?: string | null;
      student_lockdown_started_at?: string | null;
    }>('/api/portal/status', { method: 'GET' });
    if (!res.ok) return { ok: false };
    return {
      ok: true,
      status: {
        student_portal_locked: Boolean(res.student_portal_locked),
        student_lockdown_message: res.student_lockdown_message || '',
        student_lockdown_until: res.student_lockdown_until || null,
        student_lockdown_started_at: res.student_lockdown_started_at || null,
      },
    };
  } catch {
    return { ok: false };
  }
}

export async function fetchPortalSession(
  portal: PortalKind
): Promise<{ ok: boolean; user?: UserProfile; state?: AppState; error?: string }> {
  const token = getAuthToken(portal);
  if (!token) return { ok: false, error: 'No session' };
  const res = await apiFetch<{ ok: boolean; user?: UserProfile; state?: Partial<AppState>; error?: string }>(
    `/api/me?t=${Date.now()}`,
    { method: 'GET' },
    portal
  );
  if (res.ok && res.state) {
    return {
      ok: true,
      user: res.user,
      state: {
        ...EMPTY_APP_STATE,
        ...res.state,
        paymentItems: res.state.paymentItems || [],
        paymentSubmissions: res.state.paymentSubmissions || [],
      },
    };
  }
  return { ok: false, error: res.error || 'Failed to load session' };
}

export function isTransientCheckInFailure(status?: number, errorText?: string): boolean {
  if (status === 0 || status === 408 || status === 429) return true;
  if (typeof status === 'number' && status >= 500) return true;
  if (errorText && /overload|busy|locked|too many resources|timeout|failed to fetch|network|non-json/i.test(errorText)) {
    return true;
  }
  return false;
}

export async function submitAttendanceCheckIn(payload: {
  lecture_id: string;
  pin?: string;
  session_token_used?: string;
  device_fingerprint?: string;
  gps_lat?: number | null;
  gps_lng?: number | null;
  gps_accuracy_m?: number | null;
  distance_m?: number | null;
  client_captured_at?: string;
  mode?: 'online' | 'offline_synced';
}): Promise<{
  ok: boolean;
  id?: string;
  alreadyMarked?: boolean;
  error?: string;
  httpStatus?: number;
  retryable?: boolean;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
  };
  const token = getAuthToken('student');
  if (token) headers.Authorization = `Bearer ${token}`;

  const ctrl = new AbortController();
  const timeoutId = window.setTimeout(() => ctrl.abort(), 14000);
  try {
    const res = await fetch(`${API_BASE}/api/attendance/checkin`, {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    let data: { ok?: boolean; id?: string; alreadyMarked?: boolean; error?: string } = {};
    try {
      data = (await res.json()) as typeof data;
    } catch {
      return {
        ok: false,
        httpStatus: res.status,
        retryable: true,
        error: 'Server returned an unreadable response while busy.',
      };
    }
    const ok = Boolean(res.ok && data.ok);
    return {
      ok,
      id: data.id,
      alreadyMarked: data.alreadyMarked,
      error: data.error,
      httpStatus: res.status,
      retryable: ok ? false : isTransientCheckInFailure(res.status, data.error),
    };
  } catch (err) {
    const isAbort = (err as Error)?.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 0,
      retryable: true,
      error: isAbort
        ? 'Request timed out under heavy traffic.'
        : 'Brief network interruption while sending check-in.',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function submitPaymentReceiptRequest(payload: {
  item_id: string;
  sender_name: string;
  transaction_ref: string;
  file_hash: string;
  receipt_data_url: string;
  receipt_mime: string;
  receipt_filename: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  return apiFetch(
    '/api/payments/submit',
    { method: 'POST', body: JSON.stringify(payload) },
    'student'
  );
}

export async function fetchPrivatePaymentReceipt(
  portal: PortalKind,
  submissionId: string
): Promise<{
  ok: boolean;
  submission_id?: string;
  receipt_mime?: string;
  receipt_filename?: string;
  data_url?: string;
  error?: string;
}> {
  return apiFetch(
    `/api/payments/receipt/${encodeURIComponent(submissionId)}`,
    { method: 'GET' },
    portal
  );
}

export async function submitProfileRequest(payload: {
  request_type: ChangeRequestType;
  requested_value?: string;
  reason: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  return apiFetch(
    '/api/requests',
    { method: 'POST', body: JSON.stringify(payload) },
    'student'
  );
}

export async function forgotPasswordRequest(
  email: string
): Promise<{ ok: boolean; expiresAt?: string; error?: string }> {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordRequest(
  email: string,
  otpCode: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otpCode, newPassword }),
  });
}

export async function completeApprovedPasswordChange(
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  return apiFetch(
    '/api/account/update-password',
    { method: 'POST', body: JSON.stringify({ newPassword }) },
    'student'
  );
}

export async function fetchLiveLectureGeofence(
  portal: PortalKind,
  lectureId: string
): Promise<{
  ok: boolean;
  geofence?: {
    id: string;
    course_code: string;
    course_title: string;
    venue_name: string;
    gps_lat: number;
    gps_lng: number;
    geofence_radius_m: number;
    is_active: boolean;
  };
  server_time?: string;
}> {
  try {
    return await apiFetch(
      `/api/lectures/${encodeURIComponent(lectureId)}/geofence?t=${Date.now()}`,
      { method: 'GET' },
      portal
    );
  } catch {
    return { ok: false };
  }
}

export async function fetchVapidPublicKey(): Promise<{ ok: boolean; publicKey?: string }> {
  return apiFetch('/api/push/public-key', { method: 'GET' });
}

export async function subscribePushServer(
  portal: PortalKind,
  payload: { endpoint: string; keys: { p256dh: string; auth: string }; user_agent?: string }
): Promise<{ ok: boolean; error?: string }> {
  return apiFetch(
    '/api/push/subscribe',
    { method: 'POST', body: JSON.stringify(payload) },
    portal
  );
}

export async function unsubscribePushServer(
  portal: PortalKind,
  endpoint: string
): Promise<{ ok: boolean }> {
  return apiFetch(
    '/api/push/unsubscribe',
    { method: 'POST', body: JSON.stringify({ endpoint }) },
    portal
  );
}

export async function markNotificationsReadRequest(
  portal: PortalKind,
  payload: { notification_id?: string; mark_all?: boolean }
): Promise<{ ok: boolean }> {
  return apiFetch(
    '/api/notifications/mark-read',
    { method: 'POST', body: JSON.stringify(payload) },
    portal
  );
}

export async function deleteNotificationRequest(
  portal: PortalKind,
  notificationId: string
): Promise<{ ok: boolean }> {
  return apiFetch(
    '/api/notifications/delete',
    { method: 'POST', body: JSON.stringify({ notification_id: notificationId }) },
    portal
  );
}

export async function sendTestPushRequest(
  portal: PortalKind
): Promise<{ ok: boolean; sent?: number; total?: number; error?: string }> {
  return apiFetch('/api/push/test', { method: 'POST' }, portal);
}

export async function staffActionRequest(
  portal: PortalKind,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; [key: string]: unknown; error?: string }> {
  return apiFetch(
    '/api/staff/action',
    { method: 'POST', body: JSON.stringify(payload) },
    portal
  );
}

export const EMPTY_APP_STATE: AppState = {
  whitelist: [],
  users: [],
  lectures: [],
  attendance: [],
  changeRequests: [],
  securityEvents: [],
  paymentItems: [],
  paymentSubmissions: [],
  settings: {
    super_admin_email: 'wisdomnwajiaku2007@gmail.com',
    default_lat: 6.3106,
    default_lng: 7.5378,
    default_radius_m: 75,
    default_venue: 'MCT Lecture Hall',
    lockout_hours: 6,
    payment_gate_enabled: false,
    student_portal_locked: false,
    student_lockdown_message: '',
    student_lockdown_until: null,
    student_lockdown_started_at: null,
    student_lockdown_by: null,
  },
};

export type { Lecture, UserRole };
