-- ============================================================================
-- MCT Attendance System (Mechatronics Engineering - MCT)
-- Cloudflare D1 (SQLite) Production Schema — Database: MCT
-- ============================================================================

CREATE TABLE IF NOT EXISTS master_whitelist (
  id TEXT PRIMARY KEY,
  sn INTEGER NOT NULL,
  reg_no TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  moa TEXT,
  sex TEXT,
  lga TEXT,
  state_of_origin TEXT,
  nationality TEXT,
  needs_reg_update INTEGER NOT NULL DEFAULT 0,
  flag_reason TEXT,
  claimed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  reg_no TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'cr', 'super_admin')),
  email_verified INTEGER NOT NULL DEFAULT 0,
  device_fingerprint TEXT,
  device_label TEXT,
  bound_ip TEXT,
  locked_until TEXT,
  lock_reason TEXT,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lectures (
  id TEXT PRIMARY KEY,
  course_code TEXT NOT NULL,
  course_title TEXT NOT NULL,
  lecturer_name TEXT,
  venue_name TEXT NOT NULL,
  lecture_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  session_token TEXT,
  session_pin TEXT,
  opened_at TEXT,
  closed_at TEXT,
  gps_lat REAL NOT NULL DEFAULT 6.3106,
  gps_lng REAL NOT NULL DEFAULT 7.5378,
  geofence_radius_m INTEGER NOT NULL DEFAULT 75,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  lecture_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  reg_no TEXT NOT NULL,
  full_name TEXT NOT NULL,
  checked_in_at TEXT NOT NULL DEFAULT (datetime('now')),
  client_captured_at TEXT,
  session_token_used TEXT,
  device_fingerprint TEXT,
  gps_lat REAL,
  gps_lng REAL,
  gps_accuracy_m REAL,
  distance_m REAL,
  mode TEXT NOT NULL DEFAULT 'online' CHECK (mode IN ('online', 'offline_synced', 'manual_override')),
  marked_by TEXT,
  notes TEXT,
  UNIQUE (lecture_id, student_id)
);

CREATE TABLE IF NOT EXISTS course_storage (
  course_code TEXT PRIMARY KEY,
  course_title TEXT NOT NULL,
  total_sessions INTEGER NOT NULL DEFAULT 0,
  total_checkins INTEGER NOT NULL DEFAULT 0,
  records_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profile_change_requests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  reg_no TEXT NOT NULL,
  full_name TEXT NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('email_change', 'password_change', 'device_unbind')),
  requested_value TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS payment_items (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'textbook' CHECK (category IN ('portal_dues', 'textbook')),
  course_code TEXT,
  title TEXT NOT NULL,
  description TEXT,
  amount_ngn INTEGER NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  deadline TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_submissions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  reg_no TEXT NOT NULL,
  full_name TEXT NOT NULL,
  student_phone TEXT,
  amount_paid INTEGER NOT NULL,
  sender_name TEXT NOT NULL,
  transaction_ref TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  receipt_mime TEXT NOT NULL,
  receipt_filename TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected')),
  reviewed_by TEXT,
  reviewer_name TEXT,
  review_note TEXT,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT,
  UNIQUE (item_id, student_id)
);

CREATE TABLE IF NOT EXISTS payment_receipt_blobs (
  submission_id TEXT PRIMARY KEY,
  data_url TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL,
  owner_user_id TEXT,
  owner_name TEXT,
  attempted_email TEXT,
  event_type TEXT NOT NULL,
  lockout_until TEXT,
  details TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pending_otps (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  otp_code TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_whitelist_reg ON master_whitelist(reg_no);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_fp ON users(device_fingerprint);
CREATE INDEX IF NOT EXISTS idx_attendance_lecture ON attendance_records(lecture_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance_records(student_id);
CREATE INDEX IF NOT EXISTS idx_pay_sub_item ON payment_submissions(item_id);
CREATE INDEX IF NOT EXISTS idx_pay_sub_student ON payment_submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_pay_sub_hash ON payment_submissions(file_hash);
