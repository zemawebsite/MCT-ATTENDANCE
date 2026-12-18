# Supabase Project: MCT

This folder is dedicated exclusively to the **MCT** Supabase project for the ESUT Mechatronics Engineering Attendance System.

## Setup Steps (New Supabase Project Named `MCT`)
1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and click **New Project**.
2. Name the project **`MCT`** (do not reuse any existing project).
3. Open **SQL Editor** in the new `MCT` project and run:
   - [`schema.sql`](./schema.sql) (creates all tables + Row-Level Security policies)
   - [`seed_whitelist.sql`](./seed_whitelist.sql) (inserts all 170 ESUT MCT students)
4. Copy **Project URL** and **Anon / Publishable Key** from **Project Settings → API** and share them to connect live Supabase Auth/Email OTP & Phase 2 Receipt Storage.
