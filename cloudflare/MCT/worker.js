const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const TOKEN_SECRET = 'mct-esut-production-hmac-secret-2026-v1';
const OTP_TTL_MS = 5 * 60 * 1000;


function buildOtpEmailHtml(otpCode, studentName) {
  const greeting = studentName ? 'Hello ' + studentName + ',' : 'Hello,';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/></head><body style="margin:0;padding:0;background-color:#020617;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#020617;padding:32px 16px;"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#0f172a;border:1px solid #1e293b;border-radius:18px;overflow:hidden;"><tr><td style="background:linear-gradient(135deg,#0f172a 0%,#064e3b 100%);padding:28px 24px;text-align:center;border-bottom:1px solid #1e293b;"><div style="display:inline-block;padding:6px 14px;border-radius:999px;background-color:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.35);color:#34d399;font-size:12px;font-weight:700;letter-spacing:2px;margin-bottom:10px;">MCT AS</div><h1 style="margin:0;font-size:20px;font-weight:700;color:#ffffff;">Verify Your Student Account</h1><p style="margin:6px 0 0;font-size:13px;color:#94a3b8;">Mechatronics Engineering (MCT) Attendance Portal</p></td></tr><tr><td style="padding:28px 24px;"><p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#cbd5e1;">' + greeting + '</p><p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#cbd5e1;">Enter this 6-digit verification code inside <strong style="color:#ffffff;">MCT AS</strong> within <strong style="color:#34d399;">5 minutes</strong> to verify your email and bind your phone:</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;"><tr><td align="center" style="background-color:#020617;border:1px solid #10b981;border-radius:14px;padding:18px 12px;"><div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#94a3b8;margin-bottom:6px;">Your 6-Digit Verification Code</div><div style="font-family:\'Courier New\',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#34d399;padding-left:10px;">' + otpCode + '</div></td></tr></table><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;"><tr><td style="background-color:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.28);border-radius:12px;padding:14px 16px;"><p style="margin:0;font-size:12px;line-height:1.55;color:#fde68a;"><strong>Device Binding Notice:</strong> Once verified, your account is locked to your current phone (1 phone = 1 student account). This code expires in 5 minutes.</p></td></tr></table><p style="margin:0;font-size:12px;color:#64748b;">If you did not request this code, you can safely ignore this email.</p></td></tr><tr><td style="padding:16px 24px;background-color:#020617;border-top:1px solid #1e293b;text-align:center;"><p style="margin:0;font-size:11px;color:#64748b;">MCT Attendance System (MCT AS) â€¢ mct-attendance.zemawebsite.name.ng</p></td></tr></table></td></tr></table></body></html>';
}

async function sendMctOtpEmail(env, toEmail, otpCode, studentName) {
  if (!env.RESEND_API_KEY) {
    return { sent: false, reason: 'RESEND_API_KEY not configured yet' };
  }
  const from = env.RESEND_FROM || 'MCT AS <noreply@mct-attendance.zemawebsite.name.ng>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [toEmail],
      subject: 'Your MCT AS Verification Code (' + otpCode + ')',
      html: buildOtpEmailHtml(otpCode, studentName),
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(JSON.stringify({ level: 'error', resendStatus: res.status, errText }));
    return { sent: false, reason: 'Resend API error ' + res.status };
  }
  return { sent: true };
}


function buildResetEmailHtml(otpCode) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/></head><body style="margin:0;padding:0;background-color:#020617;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#020617;padding:32px 16px;"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#0f172a;border:1px solid #1e293b;border-radius:18px;overflow:hidden;"><tr><td style="background:linear-gradient(135deg,#0f172a 0%,#0c4a6e 100%);padding:28px 24px;text-align:center;border-bottom:1px solid #1e293b;"><div style="display:inline-block;padding:6px 14px;border-radius:999px;background-color:rgba(56,189,248,0.16);border:1px solid rgba(56,189,248,0.35);color:#38bdf8;font-size:12px;font-weight:700;letter-spacing:2px;margin-bottom:10px;">MCT AS</div><h1 style="margin:0;font-size:20px;font-weight:700;color:#ffffff;">Password Reset Code</h1><p style="margin:6px 0 0;font-size:13px;color:#94a3b8;">Mechatronics Engineering (MCT) Attendance Portal</p></td></tr><tr><td style="padding:28px 24px;"><p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#cbd5e1;">Enter the 6-digit code below inside <strong style="color:#ffffff;">MCT AS</strong> within <strong style="color:#38bdf8;">5 minutes</strong> to set a new password. Updating your password will <strong style="color:#34d399;">not unlink</strong> your registered device.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;"><tr><td align="center" style="background-color:#020617;border:1px solid #38bdf8;border-radius:14px;padding:18px 12px;"><div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#94a3b8;margin-bottom:6px;">Password Reset Code</div><div style="font-family:\'Courier New\',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#38bdf8;padding-left:10px;">' + otpCode + '</div></td></tr></table><p style="margin:0;font-size:12px;color:#64748b;">If you did not request this reset, you can safely ignore this email.</p></td></tr></table></td></tr></table></body></html>';
}

async function sendMctResetEmail(env, toEmail, otpCode) {
  if (!env.RESEND_API_KEY) return { sent: false };
  const from = env.RESEND_FROM || 'MCT AS <noreply@mct-attendance.zemawebsite.name.ng>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [toEmail], subject: 'MCT AS Password Reset Code (' + otpCode + ')', html: buildResetEmailHtml(otpCode) }),
  });
  return { sent: res.ok };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function normalizeReg(raw) {
  return String(raw || '').replace(/[\s/\\-]+/g, '').toUpperCase().trim();
}

function getClientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown';
}

function randomDigits(len = 6) {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000)).slice(0, len);
}

function randomTokenHex(bytesLen = 12) {
  const arr = new Uint8Array(bytesLen);
  crypto.getRandomValues(arr);
  return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function hmacSign(payloadStr, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadStr));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function createSessionToken(user, secret) {
  const payload = btoa(JSON.stringify({
    uid: user.id,
    role: user.role,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  })).replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const sig = await hmacSign(payload, secret);
  return payload + '.' + sig;
}

async function verifySessionToken(authHeader, secret) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expected = await hmacSign(payloadB64, secret);
  if (sig !== expected) return null;
  try {
    const padded = payloadB64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((payloadB64.length + 3) % 4);
    const data = JSON.parse(atob(padded));
    if (!data.uid || !data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

async function hashPassword(password) {
  const enc = new TextEncoder().encode('mct-salt-v1:' + password);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return 'sha256:' + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPassword(input, stored) {
  if (!stored) return false;
  if (stored.startsWith('sha256:')) {
    return (await hashPassword(input)) === stored;
  }
  return input === stored;
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    reg_no: u.reg_no,
    full_name: u.full_name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    email_verified: Boolean(u.email_verified),
    device_fingerprint: u.device_fingerprint,
    device_label: u.device_label,
    bound_ip: u.bound_ip || null,
    locked_until: u.locked_until,
    lock_reason: u.lock_reason,
    created_at: u.created_at,
  };
}

function isLocked(u) {
  if (!u?.locked_until) return { locked: false, remaining: '' };
  const diff = new Date(u.locked_until).getTime() - Date.now();
  if (diff <= 0) return { locked: false, remaining: '' };
  const totalMins = Math.ceil(diff / 60000);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return { locked: true, remaining: h + 'h ' + m + 'm' };
}

async function getSettings(db) {
  const rows = await db.prepare('SELECT key, value FROM system_settings').all();
  const s = {};
  for (const r of rows.results || []) s[r.key] = r.value;
  return {
    super_admin_email: s.super_admin_email || 'wisdomnwajiaku2007@gmail.com',
    default_lat: parseFloat(s.default_lat || '6.3106'),
    default_lng: parseFloat(s.default_lng || '7.5378'),
    default_radius_m: parseInt(s.default_radius_m || '75', 10),
    default_venue: s.default_venue || 'MCT Lecture Hall',
    lockout_hours: parseInt(s.lockout_hours || '6', 10),
    payment_gate_enabled: s.payment_gate_enabled === 'true',
  };
}

async function rebuildCourseStorage(db, courseCode) {
  const code = String(courseCode || '').trim().toUpperCase();
  if (!code) return;
  const lecs = await db.prepare('SELECT id, course_title FROM lectures WHERE UPPER(course_code) = ?1').bind(code).all();
  const list = lecs.results || [];
  if (list.length === 0) {
    await db.prepare('DELETE FROM course_storage WHERE course_code = ?1').bind(code).run();
    return;
  }
  const ids = list.map((l) => l.id);
  const ph = ids.map((_, i) => '?' + (i + 1)).join(',');
  const att = await db.prepare('SELECT * FROM attendance_records WHERE lecture_id IN (' + ph + ') ORDER BY checked_in_at DESC').bind(...ids).all();
  const recs = att.results || [];
  await db.prepare(
    "INSERT INTO course_storage (course_code, course_title, total_sessions, total_checkins, records_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, datetime('now')) ON CONFLICT(course_code) DO UPDATE SET course_title=excluded.course_title, total_sessions=excluded.total_sessions, total_checkins=excluded.total_checkins, records_json=excluded.records_json, updated_at=datetime('now')"
  ).bind(code, list[0].course_title, list.length, recs.length, JSON.stringify(recs)).run();
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);
    const path = url.pathname;
    const secret = env.JWT_SECRET || TOKEN_SECRET;
    const clientIp = getClientIp(request);

    try {
      if (path === '/api/health' && request.method === 'GET') {
        const [wlC, usrC, lecC, attC, crsC] = await env.DB.batch([
          env.DB.prepare('SELECT COUNT(*) as c FROM master_whitelist'),
          env.DB.prepare('SELECT COUNT(*) as c FROM users'),
          env.DB.prepare('SELECT COUNT(*) as c FROM lectures'),
          env.DB.prepare('SELECT COUNT(*) as c FROM attendance_records'),
          env.DB.prepare('SELECT COUNT(*) as c FROM course_storage'),
        ]);
        return json({
          ok: true,
          counts: {
            whitelist: wlC.results?.[0]?.c || 0,
            users: usrC.results?.[0]?.c || 0,
            lectures: lecC.results?.[0]?.c || 0,
            attendance: attC.results?.[0]?.c || 0,
            courses: crsC.results?.[0]?.c || 0,
          },
        });
      }

      // 0. VERIFY REG NUMBER ONLY (Step 1 of Student Sign-Up â€” confirms Reg No & returns official name)
      if (path === '/api/auth/check-reg' && request.method === 'POST') {
        const body = await request.json();
        const normReg = normalizeReg(body.regNo);
        if (!normReg || normReg.length < 10) {
          return json({ ok: false, error: 'Enter your complete MCT Registration Number (e.g., 2025030221234).' }, 400);
        }
        const wl = await env.DB.prepare("SELECT * FROM master_whitelist WHERE REPLACE(REPLACE(REPLACE(UPPER(reg_no), ' ', ''), '/', ''), '-', '') = ?1")
          .bind(normReg).first();
        if (!wl) {
          return json({ ok: false, error: 'Registration Number not found in the MCT database. Contact your Course Rep to be added.' }, 404);
        }
        if (wl.needs_reg_update) {
          return json({ ok: false, error: 'Your Registration Number is flagged on the roster (' + (wl.flag_reason || 'incomplete') + '). Please ask your Course Rep to update it first.' }, 400);
        }
        if (wl.claimed_by && normReg !== '2025030220000') {
          const owner = await env.DB.prepare('SELECT id, email_verified FROM users WHERE id = ?1').bind(wl.claimed_by).first();
          if (owner && owner.email_verified) {
            return json({ ok: false, error: 'This Registration Number is already registered. Please Sign In instead.' }, 409);
          }
        }
        return json({ ok: true, reg_no: wl.reg_no, full_name: wl.full_name });
      }

      // 1. LOGIN (Server-Side Auth + Device Fingerprint + Client IP Anti-Proxy Lock)
      if (path === '/api/auth/login' && request.method === 'POST') {
        const body = await request.json();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const portal = String(body.portal || 'student');
        const fpHash = String(body.device_fingerprint || '');
        const fpShort = String(body.device_short_id || fpHash.slice(0, 8).toUpperCase());
        const fpLabel = String(body.device_label || 'Registered Device');

        const user = await env.DB.prepare('SELECT * FROM users WHERE LOWER(email) = ?1').bind(email).first();
        if (!user) return json({ ok: false, error: 'No account found with this email address.' }, 401);

        const passOk = await verifyPassword(password, user.password_hash);
        if (!passOk) return json({ ok: false, error: 'Incorrect password. Please try again.' }, 401);

        if (portal === 'student' && user.role !== 'student') {
          return json({
            ok: false,
            error: user.role === 'cr'
              ? 'This is the Student Portal (MCT AS). Course Reps must sign in on MCT CR.'
              : 'This is the Student Portal (MCT AS). Admins must sign in on MCT AD.',
          }, 403);
        }
        if (portal === 'cr' && user.role !== 'cr') {
          return json({ ok: false, error: 'Access denied. MCT CR is restricted to authorized Course Reps only.' }, 403);
        }
        if (portal === 'super_admin' && user.role !== 'super_admin') {
          return json({ ok: false, error: 'Access denied. MCT AD is restricted to the Super Admin only.' }, 403);
        }

        if (user.role === 'student' && !user.email_verified) {
          return json({ ok: false, error: 'Please complete your email & device verification first.' }, 403);
        }

        const lock = isLocked(user);
        if (lock.locked) {
          return json({
            ok: false,
            error: 'Account locked for ' + lock.remaining + ' due to anti-proxy policy. Contact your Course Rep if this was an emergency.',
          }, 423);
        }

        const settings = await getSettings(env.DB);
        // STRICT DEVICE LOCK: Both Students ('student') AND Course Reps ('cr') are locked to 1 phone/device.
        // ONLY Super Admin ('super_admin') can sign in on any phone/device.
        if (user.role !== 'super_admin') {
          if (user.role === 'student') {
            const otherOwner = await env.DB.prepare(
              "SELECT * FROM users WHERE role = 'student' AND email_verified = 1 AND id != ?1 AND (device_fingerprint = ?2 OR (bound_ip IS NOT NULL AND bound_ip != 'unknown' AND bound_ip = ?3 AND device_label = ?4))"
            ).bind(user.id, fpHash, clientIp, fpLabel).first();

            if (otherOwner) {
              const until = new Date(Date.now() + settings.lockout_hours * 3600000).toISOString();
              const reason = 'Attempted login to second account (' + user.email + ') from ' + fpLabel + ' [IP: ' + clientIp + ']';
              await env.DB.batch([
                env.DB.prepare('UPDATE users SET locked_until = ?1, lock_reason = ?2 WHERE id = ?3')
                  .bind(until, reason, otherOwner.id),
                env.DB.prepare('INSERT INTO security_events (id, fingerprint, owner_user_id, owner_name, attempted_email, event_type, lockout_until, details) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
                  .bind('sec-' + Date.now(), fpShort, otherOwner.id, otherOwner.full_name, user.email, 'second_account_attempt', until,
                    'Blocked proxy login from ' + fpLabel + ' [IP: ' + clientIp + ']. Bound account (' + otherOwner.reg_no + ') locked for ' + settings.lockout_hours + ' hours.')
              ]);
              return json({
                ok: false,
                lockoutTriggered: true,
                error: 'ANTI-PROXY VIOLATION: This device is already bound to another student account. Login rejected and the bound account has been locked for ' + settings.lockout_hours + ' hours.',
              }, 403);
            }
          }

          if (user.role === 'cr') {
            const otherCr = await env.DB.prepare(
              "SELECT * FROM users WHERE role = 'cr' AND id != ?1 AND device_fingerprint IS NOT NULL AND device_fingerprint = ?2"
            ).bind(user.id, fpHash).first();
            if (otherCr) {
              return json({
                ok: false,
                error: 'This phone is already bound to another Course Rep account.',
              }, 403);
            }
          }

          if (user.device_fingerprint && fpHash && user.device_fingerprint !== fpHash) {
            const resetContact = user.role === 'cr' ? ' the Admin (MCT AD)' : ' your Course Rep';
            await env.DB.prepare('INSERT INTO security_events (id, fingerprint, owner_user_id, owner_name, attempted_email, event_type, details) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
              .bind('sec-' + Date.now(), fpShort, user.id, user.full_name, user.email, 'device_mismatch',
                (user.role === 'cr' ? 'Course Rep' : 'Student') + ' tried signing in from unrecognized phone/device (' + fpLabel + ', IP: ' + clientIp + ') instead of bound device (' + (user.device_label || 'Registered Phone') + ').')
              .run();
            return json({
              ok: false,
              error: 'This account is locked to its original registered phone (' + (user.device_label || 'Registered Device') + '). Contact' + resetContact + ' for a Device Reset.',
            }, 403);
          }

          if (!user.device_fingerprint || !user.bound_ip) {
            const isFirstBind = !user.device_fingerprint && Boolean(fpHash);
            await env.DB.prepare('UPDATE users SET device_fingerprint = COALESCE(device_fingerprint, ?1), device_label = COALESCE(device_label, ?2), bound_ip = COALESCE(bound_ip, ?3) WHERE id = ?4')
              .bind(fpHash || null, fpLabel, clientIp, user.id).run();
            user.device_fingerprint = user.device_fingerprint || fpHash;
            user.device_label = user.device_label || fpLabel;
            user.bound_ip = user.bound_ip || clientIp;

            if (isFirstBind) {
              const shortId = fpShort || ('DEV-' + fpHash.slice(0, 8).toUpperCase());
              await env.DB.prepare('INSERT INTO security_events (id, fingerprint, owner_user_id, owner_name, attempted_email, event_type, details) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
                .bind('sec-auth-' + Date.now(), shortId, user.id, user.full_name, user.email, 'device_authenticated',
                  (user.role === 'cr' ? '[Course Rep] ' : '') + user.full_name + ' (' + (user.reg_no || user.role.toUpperCase()) + ' â€¢ ' + user.email + ') authenticated "' + fpLabel + '" [ID: ' + shortId + ' â€¢ IP: ' + clientIp + ']')
                .run();
            }
          }
        }

        const token = await createSessionToken(user, secret);
        return json({ ok: true, token, user: sanitizeUser(user) });
      }

      // 2. SIGN-UP (Strictly Reg-Number Verified + IP & Device Anti-Proxy Check + 5-Minute OTP)
      if (path === '/api/auth/signup' && request.method === 'POST') {
        const body = await request.json();
        const normReg = normalizeReg(body.regNo);
        const email = String(body.email || '').trim().toLowerCase();
        const phone = String(body.phone || '').trim();
        const password = String(body.password || '');
        const fpHash = String(body.device_fingerprint || '');
        const fpShort = String(body.device_short_id || fpHash.slice(0, 8).toUpperCase());
        const fpLabel = String(body.device_label || 'Registered Device');

        if (!normReg || normReg.length < 10) {
          return json({ ok: false, error: 'Enter your complete MCT Registration Number (e.g., 2025030221234).' }, 400);
        }
        if (password.length < 6) {
          return json({ ok: false, error: 'Password must be at least 6 characters.' }, 400);
        }

        const wl = await env.DB.prepare("SELECT * FROM master_whitelist WHERE REPLACE(REPLACE(REPLACE(UPPER(reg_no), ' ', ''), '/', ''), '-', '') = ?1")
          .bind(normReg).first();
        if (!wl) {
          return json({ ok: false, error: 'Registration Number not found in the MCT Master Whitelist. Contact your Course Rep to be added.' }, 404);
        }
        if (wl.needs_reg_update) {
          return json({ ok: false, error: 'Your Registration Number is flagged on the roster (' + (wl.flag_reason || 'incomplete') + '). Pl

--- TRUNCATED ---
Response was ~13,097 tokens (limit: 6,000). Use more specific queries to reduce response size.
