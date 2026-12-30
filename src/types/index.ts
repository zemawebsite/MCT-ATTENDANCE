export type UserRole = 'student' | 'cr' | 'super_admin';

export type AdminTabKey =
  | 'schedule'
  | 'attendance'
  | 'payments'
  | 'whitelist'
  | 'requests'
  | 'accounts'
  | 'audit'
  | 'admin'
  | 'backup'
  | 'trash';

export interface WhitelistStudent {
  id: string;
  sn: number;
  reg_no: string;
  full_name: string;
  moa?: string;
  sex?: string;
  lga?: string;
  state_of_origin?: string;
  nationality?: string;
  needs_reg_update?: boolean;
  flag_reason?: string;
  claimed_by?: string | null;
}

export interface UserProfile {
  id: string;
  reg_no: string | null;
  full_name: string;
  email: string;
  phone?: string;
  role: UserRole;
  is_sub_admin?: boolean;
  allowed_tabs?: AdminTabKey[] | null;
  email_verified: boolean;
  device_fingerprint: string | null;
  device_label?: string | null;
  bound_ip?: string | null;
  locked_until: string | null;
  lock_reason?: string | null;
  last_seen_at?: string | null;
  created_at: string;
}

export interface Lecture {
  id: string;
  course_code: string;
  course_title: string;
  lecturer_name: string;
  venue_name: string;
  lecture_date: string; // YYYY-MM-DD
  start_time: string;   // HH:mm
  end_time: string;     // HH:mm
  is_active: boolean;
  session_token: string | null;
  session_pin: string | null;
  opened_at: string | null;
  closed_at: string | null;
  archived_at?: string | null;
  gps_lat: number;
  gps_lng: number;
  geofence_radius_m: number;
  created_by?: string;
  created_at: string;
}

export type AttendanceMode = 'online' | 'offline_synced' | 'manual_override';

export interface AttendanceRecord {
  id: string;
  lecture_id: string;
  student_id: string;
  reg_no: string;
  full_name: string;
  checked_in_at: string;
  client_captured_at?: string;
  session_token_used?: string | null;
  device_fingerprint?: string | null;
  gps_lat?: number | null;
  gps_lng?: number | null;
  gps_accuracy_m?: number | null;
  distance_m?: number | null;
  mode: AttendanceMode;
  marked_by?: string | null;
  notes?: string | null;
}

export interface OfflinePendingCheckIn {
  id: string;
  lecture_id: string;
  course_code: string;
  course_title: string;
  student_id: string;
  reg_no: string;
  full_name: string;
  session_token_used: string;
  session_pin_used: string;
  device_fingerprint: string;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;
  distance_m: number | null;
  client_captured_at: string;
  queued_reason?: 'offline' | 'server_busy';
  retry_count?: number;
  next_retry_at?: number;
  last_error?: string;
}

export type ChangeRequestType = 'email_change' | 'password_change' | 'device_unbind';
export type RequestStatus = 'pending' | 'approved' | 'rejected';

export interface ProfileChangeRequest {
  id: string;
  student_id: string;
  reg_no: string;
  full_name: string;
  request_type: ChangeRequestType;
  requested_value?: string;
  reason: string;
  status: RequestStatus;
  reviewed_by?: string | null;
  review_note?: string | null;
  created_at: string;
  reviewed_at?: string | null;
}

export type PaymentCategory = 'portal_dues' | 'textbook';
export type PaymentSubmissionStatus = 'pending' | 'under_review' | 'approved' | 'rejected';

export interface PaymentItem {
  id: string;
  category: PaymentCategory;
  course_code?: string | null;
  title: string;
  description?: string | null;
  amount_ngn: number;
  bank_name: string;
  account_number: string;
  account_name: string;
  deadline?: string | null;
  is_active: boolean;
  created_by?: string | null;
  created_at: string;
}

export interface PaymentSubmission {
  id: string;
  item_id: string;
  student_id: string;
  reg_no: string;
  full_name: string;
  student_phone?: string | null;
  amount_paid: number;
  sender_name: string;
  transaction_ref: string;
  file_hash: string;
  receipt_mime: string;
  receipt_filename?: string | null;
  status: PaymentSubmissionStatus;
  reviewed_by?: string | null;
  reviewer_name?: string | null;
  review_note?: string | null;
  submitted_at: string;
  reviewed_at?: string | null;
}

export interface SecurityEvent {
  id: string;
  fingerprint: string;
  owner_user_id?: string | null;
  owner_name?: string;
  attempted_email: string;
  event_type:
    | 'device_authenticated'
    | 'second_account_attempt'
    | 'device_mismatch'
    | 'device_unbound'
    | 'lockout_cleared'
    | 'duplicate_receipt_attempt'
    | 'portal_locked'
    | 'portal_lockdown_updated'
    | 'portal_unlocked'
    | 'portal_auto_unlocked';
  lockout_until?: string | null;
  details: string;
  created_at: string;
}

export interface SystemSettings {
  super_admin_email: string;
  default_lat: number;
  default_lng: number;
  default_radius_m: number;
  default_venue: string;
  lockout_hours: number;
  payment_gate_enabled: boolean;
  student_portal_locked?: boolean;
  student_lockdown_message?: string;
  student_lockdown_until?: string | null;
  student_lockdown_started_at?: string | null;
  student_lockdown_by?: string | null;
  last_backup_at?: string | null;
  last_backup_by?: string | null;
  last_backup_summary?: string | null;
}

export interface SavedVenue {
  id: string;
  name: string;
  gps_lat: number;
  gps_lng: number;
  geofence_radius_m: number;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface BackupLogItem {
  id: string;
  created_by?: string | null;
  backup_type: string;
  row_counts_json: string;
  size_bytes: number;
  notes?: string | null;
  created_at: string;
}

export type NotificationCategory =
  | 'course'
  | 'lecture'
  | 'payment'
  | 'attendance'
  | 'account'
  | 'request'
  | 'security'
  | 'system';

export interface AppNotification {
  id: string;
  recipient_role: 'student' | 'staff' | 'cr' | 'super_admin' | 'all' | 'user';
  recipient_user_id?: string | null;
  category: NotificationCategory;
  title: string;
  body: string;
  created_at: string;
  is_read: boolean;
}

export interface PortalLockdownStatus {
  student_portal_locked: boolean;
  student_lockdown_message: string;
  student_lockdown_until: string | null;
  student_lockdown_started_at: string | null;
}

export type TrashEntityType =
  | 'account'
  | 'lecture'
  | 'attendance'
  | 'payment_item'
  | 'audit_log';

export interface TrashItem {
  id: string;
  entity_type: TrashEntityType;
  entity_id: string;
  title: string;
  subtitle?: string | null;
  deleted_by?: string | null;
  deleted_at: string;
}
