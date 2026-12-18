import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Shield,
  ShieldCheck,
  Smartphone,
  User,
  UserPlus,
} from 'lucide-react';
import {
  checkRegNumberRequest,
  forgotPasswordRequest,
  loginRequest,
  resendOtpRequest,
  resetPasswordRequest,
  signupRequest,
  verifyOtpRequest,
  type PortalKind,
} from '../lib/api';
import { getDeviceFingerprint, type DeviceFingerprintResult } from '../lib/fingerprint';
import type { UserProfile } from '../types';

interface AuthScreenProps {
  portal: PortalKind;
  onAuthenticated: (user: UserProfile) => void;
}

const PORTAL_META = {
  student: {
    code: 'MCT AS',
    title: 'MCT AS — Student Portal',
    subtitle: 'Mechatronics Engineering (MCT) • Attendance Portal',
    accentBg: 'bg-emerald-600 hover:bg-emerald-500',
    iconBox: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 shadow-emerald-950/50',
    badgeText: 'text-emerald-300',
    focusBorder: 'focus:border-emerald-500',
    Icon: Cpu,
  },
  cr: {
    code: 'MCT CR',
    title: 'MCT CR — Course Rep Console',
    subtitle: 'Course Representative Portal • Mechatronics Engineering (MCT)',
    accentBg: 'bg-sky-600 hover:bg-sky-500',
    iconBox: 'bg-sky-500/15 border-sky-500/30 text-sky-400 shadow-sky-950/50',
    badgeText: 'text-sky-300',
    focusBorder: 'focus:border-sky-500',
    Icon: ClipboardList,
  },
  super_admin: {
    code: 'MCT AD',
    title: 'MCT AD — Super Admin',
    subtitle: 'System Governance Console • Mechatronics Engineering (MCT)',
    accentBg: 'bg-amber-600 hover:bg-amber-500',
    iconBox: 'bg-amber-500/15 border-amber-500/30 text-amber-400 shadow-amber-950/50',
    badgeText: 'text-amber-300',
    focusBorder: 'focus:border-amber-500',
    Icon: Shield,
  },
} as const;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ portal, onAuthenticated }) => {
  const meta = PORTAL_META[portal];
  const BrandIcon = meta.Icon;
  const isStudentPortal = portal === 'student';

  const [mode, setMode] = useState<'login' | 'signup' | 'policy' | 'verify' | 'forgot'>('login');
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [showForgotPass, setShowForgotPass] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [fp, setFp] = useState<DeviceFingerprintResult | null>(null);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Step-by-step Signup fields (Step 1: Reg No -> Step 2: Email -> Step 3: Phone & Password)
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1);
  const [stepDir, setStepDir] = useState<'forward' | 'back'>('forward');
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [regNo, setRegNo] = useState('');
  const [phone, setPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);

  // 5-Minute OTP Verification state
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(300);
  const [otpInput, setOtpInput] = useState('');
  const [resending, setResending] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getDeviceFingerprint().then(setFp);
  }, []);

  // Live 5-minute OTP countdown timer
  useEffect(() => {
    if (mode !== 'verify' || !otpExpiresAt) return;
    const tick = () => {
      const diff = Math.max(0, Math.ceil((otpExpiresAt - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [mode, otpExpiresAt]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await loginRequest(portal, email, password);
      if (!res.ok || !res.user) {
        setError(res.error || 'Unable to sign in.');
        return;
      }
      onAuthenticated(res.user);
    } catch {
      setError('Network error. Please check your internet connection and retry.');
    } finally {
      setBusy(false);
    }
  };

  const handleNextSignupStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (signupStep === 1) {
      const cleaned = regNo.replace(/[\s/\\-]+/g, '');
      if (cleaned.length < 10) {
        setError('Please enter your complete MCT Registration Number (e.g. 2025030221234).');
        return;
      }
      setBusy(true);
      try {
        const check = await checkRegNumberRequest(regNo);
        if (!check.ok || !check.full_name) {
          setError(check.error || 'Registration Number not found in the MCT database.');
          return;
        }
        setRegNo(check.reg_no || regNo);
        setFullName(check.full_name);
        setStepDir('forward');
        setSignupStep(2);
      } catch {
        setError('Network error while checking Registration Number.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (signupStep === 2) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signupEmail.trim())) {
        setError('Please enter a valid personal email address.');
        return;
      }
      setStepDir('forward');
      setSignupStep(3);
      return;
    }
    await handleSignup(e);
  };

  const handlePrevSignupStep = () => {
    setError(null);
    setStepDir('back');
    if (signupStep === 2) setSignupStep(1);
    else if (signupStep === 3) setSignupStep(2);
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
      const res = await signupRequest({
        regNo,
        fullName,
        email: signupEmail,
        phone,
        password: signupPassword,
      });
      if (!res.ok || !res.pendingUserId) {
        setError(res.error || 'Registration failed.');
        return;
      }
      setPendingUserId(res.pendingUserId);
      setOtpExpiresAt(res.expiresAt ? new Date(res.expiresAt).getTime() : Date.now() + 300000);
      setPolicyAccepted(false);
      setMode('policy');
    } catch {
      setError('Network error. Please check your connection and retry.');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptPolicy = () => {
    setError(null);
    setMode('verify');
    setInfo(
      `A 6-digit verification code has been sent to ${signupEmail} (valid for 5 minutes). Check your inbox or spam folder.`
    );
  };

  const handleResendOtp = async () => {
    if (!pendingUserId) return;
    setError(null);
    setResending(true);
    try {
      const res = await resendOtpRequest(pendingUserId);
      if (!res.ok) {
        setError(res.error || 'Unable to resend code.');
        return;
      }
      setOtpExpiresAt(res.expiresAt ? new Date(res.expiresAt).getTime() : Date.now() + 300000);
      setOtpInput('');
      setInfo(
        `A new 6-digit verification code has been sent to ${signupEmail} (valid for 5 minutes).`
      );
    } catch {
      setError('Network error while resending code.');
    } finally {
      setResending(false);
    }
  };

  const handleForgotSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await forgotPasswordRequest(forgotEmail);
      if (!res.ok) {
        setError(res.error || 'Could not send reset code.');
        return;
      }
      setForgotStep(2);
      setInfo(
        `A 6-digit password reset code has been sent to ${forgotEmail} (valid for 5 minutes).`
      );
    } catch {
      setError('Network error while sending reset code.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await resetPasswordRequest(forgotEmail, forgotOtp.trim(), forgotNewPass);
      if (!res.ok) {
        setError(res.error || 'Password reset failed.');
        return;
      }
      setMode('login');
      setForgotStep(1);
      setEmail(forgotEmail);
      setPassword('');
      setForgotOtp('');
      setForgotNewPass('');
      setInfo('Password updated! Your bound device remains linked — you can now sign in.');
    } catch {
      setError('Network error while updating password.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUserId) return;
    setError(null);
    if (secondsLeft <= 0) {
      setError('Verification code expired (5-minute limit). Tap "Resend Code" for a new one.');
      return;
    }
    setBusy(true);
    try {
      const res = await verifyOtpRequest(pendingUserId, otpInput.trim());
      if (!res.ok || !res.user) {
        setError(res.error || 'Verification failed.');
        return;
      }
      onAuthenticated(res.user);
    } catch {
      setError('Network error while verifying code.');
    } finally {
      setBusy(false);
    }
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
          {isStudentPortal && mode !== 'verify' && mode !== 'policy' && mode !== 'forgot' && (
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
                  setSignupStep(1);
                  setStepDir('forward');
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
                        ? 'admin@mct.edu'
                        : portal === 'cr'
                        ? 'cr@mct.edu'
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
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`w-full pl-10 pr-12 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none ${meta.focusBorder}`}
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-lg bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer select-none"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4 stroke-[2.2]" />
                    ) : (
                      <Eye className="w-4 h-4 stroke-[2.2]" />
                    )}
                  </button>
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
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setForgotStep(1);
                      setForgotEmail(email);
                      setError(null);
                      setInfo(null);
                    }}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </form>
          )}

          {isStudentPortal && mode === 'forgot' && (
            <div className="space-y-4 animate-step-forward">
              <div className="text-center space-y-1">
                <KeyRound className="w-8 h-8 text-sky-400 mx-auto" />
                <h2 className="text-base font-bold text-white">Reset Password</h2>
                <p className="text-xs text-slate-400">
                  Resetting your password will <strong>not unlink</strong> your registered phone.
                </p>
              </div>

              {forgotStep === 1 ? (
                <form onSubmit={handleForgotSendCode} className="space-y-3.5">
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="Your registered email address"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm transition"
                  >
                    {busy ? 'Sending Reset Code...' : 'Send 5-Minute Reset Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleForgotConfirm} className="space-y-3.5">
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="6-digit reset code"
                    className="w-full text-center tracking-[0.4em] font-mono text-xl py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sky-400 focus:outline-none focus:border-sky-500"
                  />
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showForgotPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={forgotNewPass}
                      onChange={(e) => setForgotNewPass(e.target.value)}
                      placeholder="New password (min. 6 chars)"
                      className="w-full pl-10 pr-12 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowForgotPass((p) => !p)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-lg bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer"
                    >
                      {showForgotPass ? (
                        <EyeOff className="w-4 h-4 stroke-[2.2]" />
                      ) : (
                        <Eye className="w-4 h-4 stroke-[2.2]" />
                      )}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm transition"
                  >
                    {busy ? 'Updating Password...' : 'Save New Password'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
                className="w-full text-xs text-slate-400 hover:text-slate-200"
              >
                Back to Sign In
              </button>
            </div>
          )}

          {isStudentPortal && mode === 'signup' && (
            <form onSubmit={handleNextSignupStep} className="space-y-5 overflow-hidden">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-emerald-400">Step {signupStep} of 3</span>
                  <span className="text-slate-400">
                    {signupStep === 1 && 'Verify Registration Number'}
                    {signupStep === 2 && 'Confirm Name & Email'}
                    {signupStep === 3 && 'Phone & Password'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300 ease-out"
                    style={{ width: `${(signupStep / 3) * 100}%` }}
                  />
                </div>
              </div>

              <div
                key={signupStep}
                className={stepDir === 'forward' ? 'animate-step-forward' : 'animate-step-back'}
              >
                {signupStep === 1 && (
                  <div className="space-y-2.5">
                    <div>
                      <h2 className="text-base font-bold text-white">
                        Enter your MCT Registration Number
                      </h2>
                    </div>
                    <div className="relative">
                      <Hash className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        autoFocus
                        value={regNo}
                        onChange={(e) => setRegNo(e.target.value)}
                        placeholder="e.g. 2025030221234"
                        className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                )}

                {signupStep === 2 && (
                  <div className="space-y-3.5">
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5">
                      <User className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="text-xs">
                        <div className="text-emerald-300 font-semibold">Student Record Verified</div>
                        <div className="text-white font-bold text-sm mt-0.5">{fullName}</div>
                        <div className="font-mono text-[11px] text-slate-300">{regNo}</div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h2 className="text-base font-bold text-white">Enter your email address</h2>
                      <p className="text-xs text-slate-400">
                        Use any active personal email to receive your 5-minute verification code.
                      </p>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          autoFocus
                          value={signupEmail}
                          onChange={(e) => setSignupEmail(e.target.value)}
                          placeholder="student@gmail.com"
                          className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {signupStep === 3 && (
                  <div className="space-y-3.5">
                    <div>
                      <h2 className="text-base font-bold text-white">Secure your account</h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Add your phone number and create a password for <strong>{fullName}</strong>.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-300">
                        WhatsApp / Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          autoFocus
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
                          type={showSignupPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={signupPassword}
                          onChange={(e) => setSignupPassword(e.target.value)}
                          placeholder="Min. 6 characters"
                          className="w-full pl-10 pr-12 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => setShowSignupPassword((prev) => !prev)}
                          aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-lg bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer select-none"
                        >
                          {showSignupPassword ? (
                            <EyeOff className="w-4 h-4 stroke-[2.2]" />
                          ) : (
                            <Eye className="w-4 h-4 stroke-[2.2]" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                {signupStep > 1 && (
                  <button
                    type="button"
                    onClick={handlePrevSignupStep}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 text-sm font-medium transition"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back
                  </button>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
                >
                  {signupStep === 1 ? (
                    <>
                      {busy ? 'Checking Database...' : 'Verify Reg Number'}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : signupStep === 2 ? (
                    <>
                      Continue
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      {busy ? 'Creating Account...' : 'Continue to Device Policy'}
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {isStudentPortal && mode === 'policy' && (
            <div className="space-y-4 animate-step-forward">
              <div className="text-center space-y-1">
                <ShieldCheck className="w-9 h-9 text-amber-400 mx-auto" />
                <h2 className="text-base font-bold text-white">
                  MCT AS Student Portal Instructions & Device Policy
                </h2>
                <p className="text-xs text-slate-400">
                  Read carefully before authenticating your account and binding this device.
                </p>
              </div>

              <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3 text-xs text-slate-300 leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-amber-400">1.</span>
                  <p>
                    <strong className="text-white">Strict 1-Device-to-1-Account Binding:</strong>{' '}
                    Once verified, your MCT AS account is permanently bound to this physical phone (
                    <span className="text-emerald-400 font-medium">{fp?.label || 'This Device'}</span>
                    , ID <span className="font-mono text-emerald-300">{fp?.shortId || '...'}</span>
                    ). Your device details will be registered with your Course Rep.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-amber-400">2.</span>
                  <p>
                    <strong className="text-rose-300">Zero Proxy Attendance (6-Hour Lockout):</strong>{' '}
                    Do not sign into another student's account on your phone — even in
                    Incognito/Private mode. Any second-account attempt immediately rejects login,
                    logs out all sessions on this device, and locks the bound account for{' '}
                    <strong>6 hours</strong>.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-amber-400">3.</span>
                  <p>
                    <strong className="text-white">Geofenced & Active Class Window:</strong>{' '}
                    Attendance check-in (online or offline cached) is only valid while your Course
                    Rep has turned the class window ON and you are inside the lecture hall.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-amber-400">4.</span>
                  <p>
                    <strong className="text-white">Lost or Damaged Phone:</strong> Contact your
                    Course Rep for an Emergency Device Reset.
                  </p>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyAccepted}
                  onChange={(e) => setPolicyAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700 bg-slate-900 text-emerald-500"
                />
                <span>
                  I have read and agree to the MCT AS Student Portal Instructions and Anti-Proxy
                  Device Policy, and consent to registering this device with my Course Rep.
                </span>
              </label>

              <button
                type="button"
                disabled={!policyAccepted}
                onClick={handleAcceptPolicy}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm transition"
              >
                Agree & Proceed to Device Verification
              </button>
            </div>
          )}

          {isStudentPortal && mode === 'verify' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4 animate-step-forward">
              <div className="text-center space-y-1">
                <KeyRound className="w-8 h-8 text-emerald-400 mx-auto" />
                <h2 className="text-base font-semibold text-white">Email & Device Verification</h2>
                <p className="text-xs text-slate-400">
                  Enter the 6-digit verification code sent to <strong>{signupEmail}</strong> to
                  activate your account and lock it to this phone.
                </p>
              </div>

              {/* 5-Minute Live Countdown Badge */}
              <div
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-mono font-semibold border ${
                  secondsLeft > 0
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {secondsLeft > 0
                  ? `Code expires in ${formatCountdown(secondsLeft)}`
                  : 'Code expired (5-minute limit)'}
              </div>

              <input
                type="text"
                maxLength={6}
                required
                disabled={secondsLeft <= 0}
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full text-center tracking-[0.5em] font-mono text-2xl py-3 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 disabled:opacity-40 focus:outline-none focus:border-emerald-500"
              />

              <button
                type="submit"
                disabled={busy || secondsLeft <= 0}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-sm transition"
              >
                {busy ? 'Authenticating Device...' : 'Confirm Code & Activate Account'}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resending}
                  className="inline-flex items-center gap-1 text-emerald-400 hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                  {resending ? 'Sending...' : 'Resend Code (5 min)'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-slate-400 hover:text-slate-200"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
