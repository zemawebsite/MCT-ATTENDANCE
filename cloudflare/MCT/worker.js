/**
 * MCT Attendance System — Cloudflare Worker API (Script: mct)
 * Bound to Cloudflare D1 Database: MCT
 * Supports MCT AS (Students), MCT CR (Course Rep), and MCT AD (Super Admin)
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

async function readFullState(db) {
  const [wl, users, lectures, attendance, requests, sec, settingsRows] = await db.batch([
    db.prepare('SELECT * FROM master_whitelist ORDER BY sn ASC'),
    db.prepare('SELECT * FROM users ORDER BY created_at DESC'),
    db.prepare('SELECT * FROM lectures ORDER BY lecture_date DESC, start_time ASC'),
    db.prepare('SELECT * FROM attendance_records ORDER BY checked_in_at DESC'),
    db.prepare('SELECT * FROM profile_change_requests ORDER BY created_at DESC'),
    db.prepare('SELECT * FROM security_events ORDER BY created_at DESC LIMIT 200'),
    db.prepare('SELECT key, value FROM system_settings'),
  ]);

  const sMap = {};
  for (const row of settingsRows.results || []) {
    sMap[row.key] = row.value;
  }

  return {
    whitelist: (wl.results || []).map((r) => ({
      ...r,
      needs_reg_update: Boolean(r.needs_reg_update),
    })),
    users: (users.results || []).map((r) => ({
      ...r,
      email_verified: Boolean(r.email_verified),
    })),
    lectures: (lectures.results || []).map((r) => ({
      ...r,
      is_active: Boolean(r.is_active),
    })),
    attendance: attendance.results || [],
    changeRequests: requests.results || [],
    securityEvents: sec.results || [],
    settings: {
      super_admin_email: sMap.super_admin_email || 'wisdomnwajiaku2007@gmail.com',
      default_lat: parseFloat(sMap.default_lat || '6.3106'),
      default_lng: parseFloat(sMap.default_lng || '7.5378'),
      default_radius_m: parseInt(sMap.default_radius_m || '75', 10),
      default_venue: sMap.default_venue || 'ESUT MCT Lecture Hall, Agbani',
      lockout_hours: parseInt(sMap.lockout_hours || '6', 10),
      payment_gate_enabled: sMap.payment_gate_enabled === 'true',
    },
  };
}

async function syncStateToD1(db, payload) {
  const stmts = [];

  if (Array.isArray(payload.whitelist) && payload.whitelist.length > 0) {
    for (const w of payload.whitelist) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO master_whitelist (id, sn, reg_no, full_name, moa, sex, lga, state_of_origin, nationality, needs_reg_update, flag_reason, claimed_by)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
               reg_no = excluded.reg_no,
               full_name = excluded.full_name,
               needs_reg_update = excluded.needs_reg_update,
               flag_reason = excluded.flag_reason,
               claimed_by = excluded.claimed_by`
          )
          .bind(
            w.id,
            w.sn ?? 0,
            w.reg_no,
            w.full_name,
            w.moa ?? null,
            w.sex ?? null,
            w.lga ?? null,
            w.state_of_origin ?? null,
            w.nationality ?? null,
            w.needs_reg_update ? 1 : 0,
            w.flag_reason ?? null,
            w.claimed_by ?? null
          )
      );
    }
  }

  if (Array.isArray(payload.users)) {
    const keepIds = payload.users.map((u) => u.id);
    if (keepIds.length > 0) {
      const placeholders = keepIds.map((_, i) => `?${i + 1}`).join(',');
      stmts.push(db.prepare(`DELETE FROM users WHERE id NOT IN (${placeholders})`).bind(...keepIds));
    }
    for (const u of payload.users) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO users (id, reg_no, full_name, email, phone, role, email_verified, device_fingerprint, device_label, locked_until, lock_reason, password_hash, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
               reg_no = excluded.reg_no,
               full_name = excluded.full_name,
               email = excluded.email,
               phone = excluded.phone,
               role = excluded.role,
               email_verified = excluded.email_verified,
               device_fingerprint = excluded.device_fingerprint,
               device_label = excluded.device_label,
               locked_until = excluded.locked_until,
               lock_reason = excluded.lock_reason,
               password_hash = excluded.password_hash`
          )
          .bind(
            u.id,
            u.reg_no ?? null,
            u.full_name,
            u.email,
            u.phone ?? null,
            u.role,
            u.email_verified ? 1 : 0,
            u.device_fingerprint ?? null,
            u.device_label ?? null,
            u.locked_until ?? null,
            u.lock_reason ?? null,
            u.password_hash ?? '',
            u.created_at || new Date().toISOString()
          )
      );
    }
  }

  if (Array.isArray(payload.lectures)) {
    const keepIds = payload.lectures.map((l) => l.id);
    if (keepIds.length > 0) {
      const placeholders = keepIds.map((_, i) => `?${i + 1}`).join(',');
      stmts.push(db.prepare(`DELETE FROM lectures WHERE id NOT IN (${placeholders})`).bind(...keepIds));
    } else {
      stmts.push(db.prepare('DELETE FROM lectures'));
    }
    for (const l of payload.lectures) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO lectures (id, course_code, course_title, lecturer_name, venue_name, lecture_date, start_time, end_time, is_active, session_token, session_pin, opened_at, closed_at, gps_lat, gps_lng, geofence_radius_m, created_by, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
             ON CONFLICT(id) DO UPDATE SET
               course_code = excluded.course_code,
               course_title = excluded.course_title,
               lecturer_name = excluded.lecturer_name,
               venue_name = excluded.venue_name,
               lecture_date = excluded.lecture_date,
               start_time = excluded.start_time,
               end_time = excluded.end_time,
               is_active = excluded.is_active,
               session_token = excluded.session_token,
               session_pin = excluded.session_pin,
               opened_at = excluded.opened_at,
               closed_at = excluded.closed_at,
               gps_lat = excluded.gps_lat,
               gps_lng = excluded.gps_lng,
               geofence_radius_m = excluded.geofence_radius_m`
          )
          .bind(
            l.id,
            l.course_code,
            l.course_title,
            l.lecturer_name ?? null,
            l.venue_name,
            l.lecture_date,
            l.start_time,
            l.end_time,
            l.is_active ? 1 : 0,
            l.session_token ?? null,
            l.session_pin ?? null,
            l.opened_at ?? null,
            l.closed_at ?? null,
            l.gps_lat,
            l.gps_lng,
            l.geofence_radius_m,
            l.created_by ?? null,
            l.created_at || new Date().toISOString()
          )
      );
    }
  }

  if (Array.isArray(payload.attendance)) {
    const keepIds = payload.attendance.map((a) => a.id);
    if (keepIds.length > 0) {
      const placeholders = keepIds.map((_, i) => `?${i + 1}`).join(',');
      stmts.push(
        db.prepare(`DELETE FROM attendance_records WHERE id NOT IN (${placeholders})`).bind(...keepIds)
      );
    } else {
      stmts.push(db.prepare('DELETE FROM attendance_records'));
    }
    for (const a of payload.attendance) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO attendance_records (id, lecture_id, student_id, reg_no, full_name, checked_in_at, client_captured_at, session_token_used, device_fingerprint, gps_lat, gps_lng, gps_accuracy_m, distance_m, mode, marked_by, notes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)`
          )
          .bind(
            a.id,
            a.lecture_id,
            a.student_id,
            a.reg_no,
            a.full_name,
            a.checked_in_at,
            a.client_captured_at ?? null,
            a.session_token_used ?? null,
            a.device_fingerprint ?? null,
            a.gps_lat ?? null,
            a.gps_lng ?? null,
            a.gps_accuracy_m ?? null,
            a.distance_m ?? null,
            a.mode,
            a.marked_by ?? null,
            a.notes ?? null
          )
      );
    }
  }

  if (Array.isArray(payload.changeRequests)) {
    for (const r of payload.changeRequests) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO profile_change_requests (id, student_id, reg_no, full_name, request_type, requested_value, reason, status, reviewed_by, review_note, created_at, reviewed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
               status = excluded.status,
               reviewed_by = excluded.reviewed_by,
               review_note = excluded.review_note,
               reviewed_at = excluded.reviewed_at`
          )
          .bind(
            r.id,
            r.student_id,
            r.reg_no,
            r.full_name,
            r.request_type,
            r.requested_value ?? null,
            r.reason,
            r.status,
            r.reviewed_by ?? null,
            r.review_note ?? null,
            r.created_at,
            r.reviewed_at ?? null
          )
      );
    }
  }

  if (Array.isArray(payload.securityEvents)) {
    for (const s of payload.securityEvents.slice(0, 100)) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO security_events (id, fingerprint, owner_user_id, owner_name, attempted_email, event_type, lockout_until, details, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
          )
          .bind(
            s.id,
            s.fingerprint,
            s.owner_user_id ?? null,
            s.owner_name ?? null,
            s.attempted_email ?? null,
            s.event_type,
            s.lockout_until ?? null,
            s.details,
            s.created_at
          )
      );
    }
  }

  if (payload.settings) {
    const entries = [
      ['super_admin_email', String(payload.settings.super_admin_email || 'wisdomnwajiaku2007@gmail.com')],
      ['default_lat', String(payload.settings.default_lat ?? 6.3106)],
      ['default_lng', String(payload.settings.default_lng ?? 7.5378)],
      ['default_radius_m', String(payload.settings.default_radius_m ?? 75)],
      ['default_venue', String(payload.settings.default_venue || 'ESUT MCT Lecture Hall, Agbani')],
      ['lockout_hours', String(payload.settings.lockout_hours ?? 6)],
      ['payment_gate_enabled', String(Boolean(payload.settings.payment_gate_enabled))],
    ];
    for (const [k, v] of entries) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO system_settings (key, value, updated_at) VALUES (?1, ?2, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
          )
          .bind(k, v)
      );
    }
  }

  // Execute in safe chunks of 60 statements per D1 batch
  const CHUNK_SIZE = 60;
  for (let i = 0; i < stmts.length; i += CHUNK_SIZE) {
    await db.batch(stmts.slice(i, i + CHUNK_SIZE));
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/health' && request.method === 'GET') {
        const [wlCount, userCount, lecCount, attCount] = await env.DB.batch([
          env.DB.prepare('SELECT COUNT(*) as c FROM master_whitelist'),
          env.DB.prepare('SELECT COUNT(*) as c FROM users'),
          env.DB.prepare('SELECT COUNT(*) as c FROM lectures'),
          env.DB.prepare('SELECT COUNT(*) as c FROM attendance_records'),
        ]);
        return json({
          ok: true,
          service: 'MCT Attendance API (Cloudflare D1)',
          database: 'MCT',
          counts: {
            whitelist: wlCount.results?.[0]?.c || 0,
            users: userCount.results?.[0]?.c || 0,
            lectures: lecCount.results?.[0]?.c || 0,
            attendance: attCount.results?.[0]?.c || 0,
          },
        });
      }

      if (path === '/api/state' && request.method === 'GET') {
        const state = await readFullState(env.DB);
        return json({ ok: true, state });
      }

      if (path === '/api/state' && (request.method === 'PUT' || request.method === 'POST')) {
        const body = await request.json();
        await syncStateToD1(env.DB, body);
        return json({ ok: true, synced_at: new Date().toISOString() });
      }

      return json({ ok: false, error: 'Not Found' }, 404);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', path, message: err?.message || String(err) }));
      return json({ ok: false, error: err?.message || 'Internal Server Error' }, 500);
    }
  },
};
