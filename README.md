# MCT Attendance System (MCT AS) — ESUT

Official **Mechatronics Engineering (MCT)** Attendance System for Enugu/Ebonyi State University of Science and Technology (ESUT). Built as an offline-first, anti-proxy, geofenced Progressive Web App (PWA).

## Live Web Apps & URLs
- **MCT AS (Students)**: `https://zemawebsite.github.io/MCT-ATTENDANCE/`
- **MCT CR (Course Rep)**: `https://zemawebsite.github.io/MCT-ATTENDANCE/mct-cr/`
- **MCT AD (Super Admin)**: `https://zemawebsite.github.io/MCT-ATTENDANCE/mct-ad/`

## Key Features
- **Three Role-Based Dashboards**:
  - **Student Portal**: Personalized greeting & daily lecture timeline, active/past lecture search, geofenced & PIN-verified check-in, offline caching & auto-sync, attendance history, and credential change requests (preserving device binding).
  - **Course Rep (CR) / Sub-Admin Dashboard**: Daily schedule & live ON/OFF attendance windows with 6-digit rotating PINs, GPS venue coordinate capture, per-lecture & combined daily CSV exports, manual attendance override for students without phones, 170-student Master Whitelist management (with inline editing & CSV import), and emergency device unbind.
  - **Super Admin Console** (`wisdomnwajiaku2007@gmail.com`): Full system override — delete attendance records, delete accounts, promote/demote Course Reps, audit anti-proxy lockouts, and configure ESUT geofence & lockout settings.
- **Strict Anti-Proxy Device Binding**: 1 physical device ↔ 1 student account using multi-layered browser/hardware fingerprinting. Attempting to sign into or register a second account on a bound phone rejects the attempt and enforces a **6-hour lockout** on the original bound account.
- **Pre-Loaded ESUT MCT Whitelist**: All **170 students** from the official departmental class list are pre-seeded, with incomplete/duplicate Reg Nos automatically flagged for 1-click CR correction.

## Connecting Supabase Later (2 Minutes)
The app works immediately in **Local Mode** out of the box. When Supabase is ready:
1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in the **Supabase SQL Editor**.
2. In your GitHub repo **Settings → Secrets and variables → Actions**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Re-run the **Deploy MCT Attendance System to GitHub Pages** GitHub Action — the live site will switch automatically to Supabase.
