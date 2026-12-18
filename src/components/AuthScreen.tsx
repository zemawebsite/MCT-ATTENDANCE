import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Cpu,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  Smartphone,
  User,
  UserPlus,
} from 'lucide-react';
import { getDeviceFingerprint, type DeviceFingerprintResult } from '../lib/fingerprint';
import {
  authenticateWithDeviceLock,
  registerStudentAccount,
  saveLocalState,
  setSavedSessionUserId,
  type AppState,
  type PortalKind,
} from '../lib/store';
import { isSupabaseConfigured, SUPER_ADMIN_EMAIL } from '../lib/supabase';
import type { UserProfile } from '../types';

interface AuthScreenProps {
  portal: PortalKind;
  state: AppState;
  onStateChange: (next: AppState) => void;
  onAuthenticated: (user: UserProfile) => void;
}

const PORTAL_META = {
  student: {
    code: 'MCT AS',
    title: 'MCT AS — Student Portal',
    subtitle: 'ESUT Mechatronics Engineering • Offline-First & Anti-Proxy PWA',
    accentBg: 'bg-emerald-600 hover:bg-emerald-500',
    iconBox: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 shadow-emerald-950/50',
    badgeText: 'text-emerald-300',
    focusBorder: 'focus:border-emerald-500',
    Icon: Cpu,
  },
  cr: {
    code: 'MCT CR',
    title: 'MCT CR — Course Rep Console',
    subtitle: 'Course Representative Portal • ESUT Mechatronics Engineering',
    accentBg: 'bg-sky-600 hover:bg-sky-500',
    iconBox: 'bg-sky-500/15 border-sky-500/30 text-sky-400 shadow-sky-950/50',
    badgeText: 'text-sky-300',
    focusBorder: 'focus:border-sky-500',
    Icon: ClipboardList,
  },
  super_admin: {
    code: 'MCT AD',
    title: 'MCT AD — Super Admin',
    subtitle: 'System Governance & Override Console • ESUT Mechatronics Engineering',
    accentBg: 'bg-amber-600 hover:bg-amber-500',
    iconBox: 'bg-amber-500/15 border-amber-500/30 text-amber-400 shadow-amber-950/50',
    badgeText: 'text-amber-300',
    focusBorder: 'focus:border-amber-500',
    Icon: Shield,
  },
} as const;

export const AuthScreen: React.FC<AuthScreenProps> = ({
  portal,
  state,
  onStateChange,
  onAuthenticated,
}) => {
  const meta = PORTAL_META[portal];
  const BrandIcon = meta.Icon;
  const isStudentPortal = portal === 'student';

  const [mode, setMode] = useState<'login' | 'signup' | 'verify'>('login');
  const [fp, setFp] = useState<DeviceFingerprintResult | null>(null);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Signup fields (Student portal only)
  const [regNo, setRegNo] = useState('');
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');

  // OTP Verification state
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [expectedOtp, setExpectedOtp] = useState<string>('');
  const [otpInput, setOtpInput] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getDeviceFingerprint().then(setFp);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await authenticateWithDeviceLock(state, email, password, portal);
      onStateChange(res.nextState);
      if (!res.ok || !res.user) {
        setError(res.error || 'Unable to sign in.');
        return;
      }
      onAuthenticated(res.user);
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (signupPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await registerStudentAccount(state, {
        regNo,
        fullName,
        email: signupEmail,
        phone,
        password: signupPassword,
      });
      onStateChange(res.nextState);
      if (!res.ok || !res.pendingUserId || !res.otpCode) {
        setError(res.error || 'Registration failed.');
        return;
      }
      setPendingUserId(res.pendingUserId);
      setExpectedOtp(res.otpCode);
      setMode('verify');
      setInfo(
        isSupabaseConfigured
          ? `A 6-digit verification code has been sent to ${signupEmail}.`
          : `Local Mode Email OTP (simulated inbox for ${signupEmail}): ${res.otpCode}`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (otpInput.trim() !== expectedOtp) {
      setError('Invalid 6-digit OTP code. Please check and try again.');
      return;
    }
    if (!pendingUserId) return;
    const nextState: AppState = {
      ...state,
      users: state.users.map((u) =>
        u.id === pendingUserId ? { ...u, email_verified: true } : u
      ),
    };
    saveLocalState(nextState);
    setSavedSessionUserId(pendingUserId, 'student');
    onStateChange(nextState);
    const verifiedUser = nextState.users.find((u) => u.id === pendingUserId);
    if (verifiedUser) onAuthenticated(verifiedUser);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div
            className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl border shadow-lg ${meta.iconBox}`}
          >
            <BrandIcon className="w-8 h-8" />
          </div>
          <div>
            <span
              className={`inline-block text-[11px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-800 ${meta.badgeText} mb-1.5`}
            >
              {meta.code}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-white">{meta.title}</h1>
            <p className="text-xs text-slate-400 mt-1">{meta.subtitle}</p>
          </div>
        </div>

        {/* Device Fingerprint Banner */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <Smartphone className={`w-4 h-4 shrink-0 ${meta.badgeText}`} />
            <span className="truncate">{fp ? fp.label : 'Detecting device...'}</span>
          </div>
          <span
            className={`font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 shrink-0 ${meta.badgeText}`}
          >
            {fp ? fp.shortId : '...'}
          </span>
        </div>

        {/* Main Auth Card */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-5">
          {isStudentPortal && mode !== 'verify' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  mode === 'login'
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setInfo(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition ${
                  mode === 'signup'
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Student Sign Up
              </button>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      portal === 'super_admin'
                        ? SUPER_ADMIN_EMAIL
                        : portal === 'cr'
                        ? 'cr.mct@esut.edu.ng'
                        : 'you@gmail.com'
                    }
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none ${meta.focusBorder}`}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none ${meta.focusBorder}`}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className={`w-full py-2.5 rounded-xl ${meta.accentBg} disabled:opacity-50 text-white font-semibold text-sm transition flex items-center justify-center gap-2`}
              >
                <ShieldCheck className="w-4 h-4" />
                {busy
                  ? 'Verifying Credentials...'
                  : portal === 'student'
                  ? 'Sign In to MCT AS'
                  : portal === 'cr'
                  ? 'Sign In to MCT CR'
                  : 'Sign In to MCT AD'}
              </button>

              {isStudentPortal && (
                <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                  <strong className="text-amber-400">Anti-Proxy Policy:</strong> 1 phone = 1
                  student account. Attempting to sign into a second account on this device triggers
                  a <strong>{state.settings.lockout_hours}-hour lockout</strong>.
                </p>
              )}
            </form>
          )}

          {isStudentPortal && mode === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  ESUT Registration Number <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                  placeholder="e.g. 2025030227489"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  Official Full Name <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Surname Firstname Middlename"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  Your Personal Email (for OTP Verification) <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="student@gmail.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  WhatsApp / Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="080..."
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  Create Password <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                {busy ? 'Checking MCT Whitelist...' : 'Verify Whitelist & Bind Device'}
              </button>
            </form>
          )}

          {isStudentPortal && mode === 'verify' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="text-center space-y-1">
                <KeyRound className="w-8 h-8 text-emerald-400 mx-auto" />
                <h2 className="text-base font-semibold text-white">Email & Device Verification</h2>
                <p className="text-xs text-slate-400">
                  Enter the 6-digit verification code sent to <strong>{signupEmail}</strong> to
                  activate your account and lock it to this phone.
                </p>
              </div>
              <input
                type="text"
                maxLength={6}
                required
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full text-center tracking-[0.5em] font-mono text-2xl py-3 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition"
              >
                Confirm Code & Activate Account
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-xs text-slate-400 hover:text-slate-200"
              >
                Back to Sign In
              </button>
            </form>
          )}
        </div>

        {/* Local Mode Helper (Scoped strictly to THIS web app only) */}
        {!isSupabaseConfigured && mode === 'login' && (
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-2">
            {portal === 'student' && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                <strong className="text-emerald-400">Student Sign-Up Ready:</strong> All 170 ESUT
                MCT students are pre-loaded. Switch to <strong>Student Sign Up</strong> and use any
                Reg No & Name from the class list (e.g.{' '}
                <span className="font-mono text-slate-200">2025030224224</span> — Aga Munachi Aga).
              </p>
            )}
            {portal === 'cr' && (
              <button
                type="button"
                onClick={() => {
                  setEmail('cr.mct@esut.edu.ng');
                  setPassword('cr1234');
                  setError(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-left text-xs transition border border-slate-700 flex items-center justify-between"
              >
                <div>
                  <div className="font-semibold text-sky-300">Fill Local MCT CR Account</div>
                  <div className="text-[10px] text-slate-400">cr.mct@esut.edu.ng</div>
                </div>
                <span className="text-[10px] font-mono text-slate-400">cr1234</span>
              </button>
            )}
            {portal === 'super_admin' && (
              <button
                type="button"
                onClick={() => {
                  setEmail(SUPER_ADMIN_EMAIL);
                  setPassword('admin1234');
                  setError(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-left text-xs transition border border-slate-700 flex items-center justify-between"
              >
                <div>
                  <div className="font-semibold text-amber-300">Fill Local MCT AD Account</div>
                  <div className="text-[10px] text-slate-400">{SUPER_ADMIN_EMAIL}</div>
                </div>
                <span className="text-[10px] font-mono text-slate-400">admin1234</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
