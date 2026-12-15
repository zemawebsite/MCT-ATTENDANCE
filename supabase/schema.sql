-- ============================================================================
-- MCT Attendance System (MCT AS) — ESUT Mechatronics Engineering
-- Complete Supabase PostgreSQL Schema + Row-Level Security
-- Run this once in Supabase SQL Editor when you connect your Supabase project.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Master Whitelist (Pre-populated from official CR class list)
create table if not exists public.master_whitelist (
  id uuid primary key default gen_random_uuid(),
  sn integer,
  reg_no text not null unique,
  full_name text not null,
  moa text,
  sex text,
  lga text,
  state_of_origin text,
  nationality text,
  needs_reg_update boolean not null default false,
  flag_reason text,
  claimed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Profiles (Students, Course Reps, Super Admin)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  reg_no text unique,
  full_name text not null,
  email text not null unique,
  phone text,
  role text not null default 'student' check (role in ('student', 'cr', 'super_admin')),
  email_verified boolean not null default false,
  device_fingerprint text,
  device_label text,
  passkey_credential_id text,
  locked_until timestamptz,
  lock_reason text,
  -- Reserved for the upcoming Payment & Textbook Verification module
  payment_status text not null default 'not_required' check (payment_status in ('not_required', 'unpaid', 'pending', 'under_review', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Device Registry (Enforces strict 1-device-to-1-account anti-proxy rule)
create table if not exists public.device_bindings (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  device_label text,
  bound_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- 4. Security / Anti-Proxy Violation Audit Log
create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null,
  owner_user_id uuid references public.profiles(id) on delete set null,
  attempted_email text,
  event_type text not null,
  lockout_until timestamptz,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 5. Daily Lectures & Attendance Windows
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  course_code text not null,
  course_title text not null,
  lecturer_name text,
  venue_name text not null,
  lecture_date date not null default current_date,
  start_time text not null,
  end_time text not null,
  is_active boolean not null default false,
  session_token text,
  session_pin text,
  opened_at timestamptz,
  closed_at timestamptz,
  gps_lat double precision not null default 6.3106,
  gps_lng double precision not null default 7.5378,
  geofence_radius_m integer not null default 75,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 6. Attendance Records (Online + Offline-Synced + Manual CR Overrides)
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  reg_no text not null,
  full_name text not null,
  checked_in_at timestamptz not null default now(),
  client_captured_at timestamptz,
  session_token_used text,
  device_fingerprint text,
  gps_lat double precision,
  gps_lng double precision,
  gps_accuracy_m double precision,
  distance_m double precision,
  mode text not null default 'online' check (mode in ('online', 'offline_synced', 'manual_override')),
  marked_by uuid references public.profiles(id) on delete set null,
  notes text,
  unique (lecture_id, student_id)
);

-- 7. Student Profile Change Requests (Email / Password change without unlinking device)
create table if not exists public.profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  reg_no text not null,
  full_name text not null,
  request_type text not null check (request_type in ('email_change', 'password_change', 'device_unbind')),
  requested_value text,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 8. System Settings (Default ESUT coordinates, Super Admin config, future Payment Gate toggle)
create table if not exists public.system_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.system_settings (key, value)
values
  ('super_admin_email', '"wisdomnwajiaku2007@gmail.com"'::jsonb),
  ('default_geofence', '{"lat": 6.3106, "lng": 7.5378, "radius_m": 75, "venue": "ESUT MCT Lecture Hall, Agbani"}'::jsonb),
  ('lockout_hours', '6'::jsonb),
  ('payment_gate_enabled', 'false'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- Row-Level Security (RLS) Policies
-- ============================================================================
alter table public.master_whitelist enable row level security;
alter table public.profiles enable row level security;
alter table public.device_bindings enable row level security;
alter table public.security_events enable row level security;
alter table public.lectures enable row level security;
alter table public.attendance_records enable row level security;
alter table public.profile_change_requests enable row level security;
alter table public.system_settings enable row level security;

-- Helper function to check role
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Master Whitelist: anyone can verify their reg_no during signup; CR & Super Admin can manage
create policy "whitelist_read_all" on public.master_whitelist for select using (true);
create policy "whitelist_manage_staff" on public.master_whitelist for all
  using (public.current_user_role() in ('cr', 'super_admin'));

-- Profiles: users read own profile; CR & Super Admin read all; Super Admin can delete
create policy "profiles_read" on public.profiles for select
  using (id = auth.uid() or public.current_user_role() in ('cr', 'super_admin'));
create policy "profiles_insert_own" on public.profiles for insert
  with check (id = auth.uid());
create policy "profiles_update" on public.profiles for update
  using (id = auth.uid() or public.current_user_role() in ('cr', 'super_admin'));
create policy "profiles_delete_super" on public.profiles for delete
  using (public.current_user_role() = 'super_admin');

-- Lectures: all authenticated users read; CR & Super Admin create/update; Super Admin delete
create policy "lectures_read_all" on public.lectures for select using (true);
create policy "lectures_manage_staff" on public.lectures for all
  using (public.current_user_role() in ('cr', 'super_admin'));

-- Attendance: students read/insert own; CR & Super Admin read/insert all; Super Admin delete
create policy "attendance_read" on public.attendance_records for select
  using (student_id = auth.uid() or public.current_user_role() in ('cr', 'super_admin'));
create policy "attendance_insert" on public.attendance_records for insert
  with check (student_id = auth.uid() or public.current_user_role() in ('cr', 'super_admin'));
create policy "attendance_delete_super" on public.attendance_records for delete
  using (public.current_user_role() = 'super_admin');

-- Profile Change Requests
create policy "requests_read" on public.profile_change_requests for select
  using (student_id = auth.uid() or public.current_user_role() in ('cr', 'super_admin'));
create policy "requests_insert_own" on public.profile_change_requests for insert
  with check (student_id = auth.uid());
create policy "requests_update_staff" on public.profile_change_requests for update
  using (public.current_user_role() in ('cr', 'super_admin'));

-- Device Bindings & Security Events
create policy "bindings_read" on public.device_bindings for select using (true);
create policy "bindings_manage" on public.device_bindings for all
  using (user_id = auth.uid() or public.current_user_role() in ('cr', 'super_admin'));

create policy "security_events_read_staff" on public.security_events for select
  using (public.current_user_role() in ('cr', 'super_admin'));
create policy "security_events_insert_any" on public.security_events for insert
  with check (true);

create policy "settings_read_all" on public.system_settings for select using (true);
create policy "settings_manage_super" on public.system_settings for all
  using (public.current_user_role() = 'super_admin');
