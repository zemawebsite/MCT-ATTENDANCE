import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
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
import { AnimatedMctLogo } from './AnimatedMctLogo';
import { MorphingOtpVerifier } from './MorphingOtpVerifier';
import {
  MorphingWaveHeader,
  PORTAL_WAVE_THEMES,
  type WaveVariant,
} from './MorphingWaveHeader';

interface AuthScreenProps {
  portal: PortalKind;
  onAuthenticated: (user: UserProfile) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ portal, onAuthenticated }) => {
  const theme = PORTAL_WAVE_THEMES[portal];
  const isStudentPortal = portal === 'student';

  const [mode, setMode] = useState<'login' | 'signup' | 'policy' | 'verify' | 'forgot'>(() => {
    if (!isStudentPortal) return 'login';
    try {
      return localStorage.getItem('mct_student_registered') === 'true' ? 'login' : 'signup';
    } catch {
      return 'signup';
    }
  });
  const [forgotStep, setForgotStep] = useState<1 | 2 | 3>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [showForgotPass, setShowForgotPass] = useState(false);
  const [forgotExpiresAt, setForgotExpiresAt] = useState<number | null>(null);
  const [forgotSecondsLeft, setForgotSecondsLeft] = useState<number>(300);
  const [forgotResending, setForgotResending] = useState(false);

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
  const [resending, setResending] = useState(false);
  const verifiedUserRef = useRef<UserProfile | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getDeviceFingerprint().then(setFp);
  }, []);

  // Live 5-minute OTP countdown timer (Sign-Up)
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

  // Live 5-minute OTP countdown timer (Forgot Password)
  useEffect(() => {
    if (mode !== 'forgot' || forgotStep !== 3 || !forgotExpiresAt) return;
    const tick = () => {
      const diff = Math.max(0, Math.ceil((forgotExpiresAt - Date.now()) / 1000));
      setForgotSecondsLeft(diff);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [mode, forgotStep, forgotExpiresAt]);

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    if (nextMode === 'signup') {
      setSignupStep(1);
      setStepDir('forward');
    }
    setError(null);
    setInfo(null);
  };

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
      if (portal === 'student') {
        try {
          localStorage.setItem('mct_student_registered', 'true');
        } catch {
          // Ignore storage errors
        }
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
          setError(check.error || 'Registration Number not found in official MCT records.');
          return;
        }
        setRegNo(check.reg_no || regNo);
        setFullName(check.full_name);
        setStepDir('forward');
        setSignupStep(2);
      } catch {
        setError('Network error while verifying Registration Number.');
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
    setInfo(null);
    setMode('verify');
  };

  const handleResendOtp = async () => {
    if (!pendingUserId) return;
    setError(null);
    setResending(true);
    try {
      const res = await resendOtpRequest(pendingUserId);
      if (res.ok) {
        setOtpExpiresAt(res.expiresAt ? new Date(res.expiresAt).getTime() : Date.now() + 300000);
      }
    } finally {
      setResending(false);
    }
  };

  const handleVerifySignupCode = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      if (!pendingUserId) {
        return { ok: false, error: 'Session expired. Please restart sign-up.' };
      }
      const res = await verifyOtpRequest(pendingUserId, code.trim());
      if (!res.ok || !res.user) {
        return { ok: false, error: res.error || "That code isn't right." };
      }
      verifiedUserRef.current = res.user;
      return { ok: true };
    },
    [pendingUserId]
  );

  const handleVerifiedSignupComplete = useCallback(() => {
    if (verifiedUserRef.current) {
      try {
        localStorage.setItem('mct_student_registered', 'true');
      } catch {
        // Ignore storage errors
      }
      onAuthenticated(verifiedUserRef.current);
    }
  }, [onAuthenticated]);

  // Forgot Password handlers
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
      setForgotExpiresAt(Date.now() + 300000);
      setForgotStep(2);
    } catch {
      setError('Network error while sending reset code.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPasswordNext = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (forgotNewPass.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setForgotStep(3);
  };

  const handleResendForgotCode = async () => {
    setForgotResending(true);
    try {
      const res = await forgotPasswordRequest(forgotEmail);
      if (res.ok) {
        setForgotExpiresAt(Date.now() + 300000);
      }
    } finally {
      setForgotResending(false);
    }
  };

  const handleVerifyForgotCode = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await resetPasswordRequest(forgotEmail, code.trim(), forgotNewPass);
      if (!res.ok) {
        return { ok: false, error: res.error || "That code isn't right." };
      }
      return { ok: true };
    },
    [forgotEmail, forgotNewPass]
  );

  const handleForgotVerifiedComplete = useCallback(() => {
    setMode('login');
    setForgotStep(1);
    setEmail(forgotEmail);
    setPassword('');
    setForgotNewPass('');
    setInfo('Password updated! Your bound device remains linked — sign in below.');
  }, [forgotEmail]);

  // Dynamic Wave Variant + Header Copy
  const waveVariant: WaveVariant =
    mode === 'login'
      ? 'login'
      : mode === 'signup'
      ? (`signup-${signupStep}` as WaveVariant)
      : mode === 'policy'
      ? 'policy'
      : mode === 'verify'
      ? 'verify'
      : 'forgot';

  const waveContent = (() => {
    if (mode === 'login') {
      return {
        headline: 'Welcome Back',
        subheadline:
          portal === 'student'
            ? 'Sign in to check in for active MCT lectures.'
            : portal === 'cr'
            ? 'Sign in to manage MCT lectures & student attendance.'
            : 'Sign in to the MCT system governance console.',
      };
    }
    if (mode === 'signup') {
      if (signupStep === 1) {
        return {
          headline: 'Create Account',
          subheadline: 'Step 1 of 3 • Verify your MCT Registration Number.',
        };
      }
      if (signupStep === 2) {
        return {
          headline: 'Almost There',
          subheadline: 'Step 2 of 3 • Add your personal email for verification.',
        };
      }
      return {
        headline: 'Secure Your Profile',
        subheadline: 'Step 3 of 3 • Add your phone number and password.',
      };
    }
    if (mode === 'policy') {
      return {
        headline: 'Portal Instructions',
        subheadline: 'Review the 1-Device Anti-Proxy Policy before activating.',
      };
    }
    if (mode === 'verify') {
      return {
        headline: 'Verify Your Email',
        subheadline: '6-digit verification & device binding.',
      };
    }
    return {
      headline: 'Reset Password',
      subheadline: 'Recover access without unlinking your bound phone.',
    };
  })();

  return (
    <div className="min-h-[100dvh] w-full bg-white sm:bg-[#05080f] flex flex-col sm:items-center sm:justify-center sm:p-6 lg:p-10 relative overflow-x-hidden">
      {/* Ambient Desktop/Tablet Backdrop Glow */}
      <div
        className="hidden sm:block pointer-events-none fixed -top-32 -left-24 w-96 h-96 rounded-full blur-3xl opacity-25"
        style={{ background: theme.gradMid }}
      />
      <div
        className="hidden sm:block pointer-events-none fixed -bottom-32 -right-24 w-96 h-96 rounded-full blur-3xl opacity-20"
        style={{ background: theme.gradEnd }}
      />

      {/* Responsive Container:
          - Mobile (<640px): Full-bleed edge-to-edge native mobile app sheet
          - Tablet (640px-1023px): Centered 470px elevated rounded-[32px] card
          - Desktop (>=1024px): Wide 960px 2-column split card (Left Brand Showcase + Right Morphing Wave Stage) */}
      <div className="relative z-10 w-full flex-1 sm:flex-initial sm:max-w-[470px] lg:max-w-[960px] bg-white sm:rounded-[32px] sm:shadow-2xl sm:overflow-hidden lg:grid lg:grid-cols-12 flex flex-col">
        {/* DESKTOP LEFT SHOWCASE PANEL (>= 1024px) */}
        <aside
          className={`hidden lg:flex lg:col-span-5 relative flex-col justify-between p-9 text-white overflow-hidden bg-gradient-to-br ${theme.desktopPanelBg}`}
        >
          {/* Decorative Ambient Circles */}
          <div className="pointer-events-none absolute -top-16 -right-16 w-56 h-56 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute bottom-12 -left-16 w-52 h-52 rounded-full bg-white/10 blur-2xl" />

          <div className="relative z-10 space-y-6">
            <div className="inline-flex items-center gap-3">
              <AnimatedMctLogo portal={portal} className="w-16 h-16" />
              <div>
                <span className="inline-block text-[11px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20">
                  {theme.code}
                </span>
                <h2 className="text-xl font-extrabold tracking-tight mt-1">{theme.name}</h2>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <h3 className="text-2xl font-extrabold leading-snug">
                Smart Attendance for Mechatronics Engineering
              </h3>
              <p className="text-xs text-white/80 leading-relaxed">
                {isStudentPortal
                  ? 'Fast lecture check-ins with strict 1-device anti-proxy protection, 5-minute OTP verification, and offline hall caching.'
                  : portal === 'cr'
                  ? 'Start geofenced lecture windows, receive instant sound alerts on check-ins, and manage student records in real time.'
                  : 'Full departmental oversight, per-course attendance storage, security telemetry, and instant overrides.'}
              </p>
            </div>

            {/* Feature Pills */}
            <div className="space-y-2.5 pt-2 text-xs">
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs">
                <ShieldCheck className="w-4 h-4 text-white shrink-0" />
                <span>
                  {isStudentPortal
                    ? '1-Device-to-1-Student Anti-Proxy Lock'
                    : 'Real-Time Device & Attendance Telemetry'}
                </span>
              </div>
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs">
                <Sparkles className="w-4 h-4 text-white shrink-0" />
                <span>
                  {isStudentPortal
                    ? '24-Hour Persistent App Session'
                    : 'Instant Audio & Push Notifications'}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Live Device Fingerprint Card */}
          <div className="relative z-10 mt-8 p-4 rounded-2xl bg-black/25 border border-white/15 backdrop-blur-md">
            <div className="text-[10px] uppercase tracking-wider text-white/70 font-semibold mb-1">
              Detected Device Signature
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-medium truncate">
                <Smartphone className="w-4 h-4 shrink-0 text-white/90" />
                <span className="truncate">{fp ? fp.label : 'Detecting device...'}</span>
              </div>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-white/15 border border-white/20 shrink-0">
                {fp ? fp.shortId : '...'}
              </span>
            </div>
          </div>
        </aside>

        {/* INTERACTIVE MORPHING WAVE + WHITE SHEET STAGE (Full screen on mobile, right 7 cols on desktop) */}
        <div className="lg:col-span-7 flex-1 flex flex-col bg-white text-slate-900">
          {/* Top Animated Multi-Layered Bezier Wave Header */}
          <MorphingWaveHeader
            portal={portal}
            variant={waveVariant}
            headline={waveContent.headline}
            subheadline={waveContent.subheadline}
            rightBadge={
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/20 backdrop-blur-md border border-white/20 text-[11px] text-white font-mono">
                <Smartphone className="w-3.5 h-3.5 text-white/90 shrink-0" />
                <span>{fp ? fp.shortId : '...'}</span>
              </div>
            }
          />

          {/* Clean White Bottom Sheet */}
          <div className="flex-1 px-6 sm:px-8 pt-2 pb-8 flex flex-col justify-between">
            <div className="space-y-5">
              {/* Sign Up / Sign In Pill Switcher (Student portal starts on Sign Up first!) */}
              {isStudentPortal && mode !== 'verify' && mode !== 'policy' && mode !== 'forgot' && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-slate-100 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`py-2 text-xs sm:text-sm font-bold rounded-full transition-all duration-300 cursor-pointer ${
                      mode === 'signup'
                        ? `text-white shadow-sm ${theme.pillBtn}`
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Sign Up
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`py-2 text-xs sm:text-sm font-bold rounded-full transition-all duration-300 cursor-pointer ${
                      mode === 'login'
                        ? `text-white shadow-sm ${theme.pillBtn}`
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Sign In
                  </button>
                </div>
              )}

              {/* Alerts */}
              {error && mode !== 'verify' && !(mode === 'forgot' && forgotStep === 3) && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs leading-relaxed animate-step-forward">
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span className="font-medium">{error}</span>
                </div>
              )}

              {info && mode !== 'verify' && (
                <div
                  className={`flex items-start gap-2.5 p-3.5 rounded-2xl border text-xs leading-relaxed animate-step-forward ${theme.accentSoftBg} ${theme.accentSoftBorder} text-slate-800`}
                >
                  <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${theme.accentText}`} />
                  <span className="font-medium">{info}</span>
                </div>
              )}

              {/* ==================== LOGIN FORM (Minimalist Underline Inputs + Pill Button) ==================== */}
              {mode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-5 animate-step-forward">
                  {/* Email Underline Input */}
                  <div className="group">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Email Address
                    </label>
                    <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                      <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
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
                        className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      <span
                        className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                      />
                    </div>
                  </div>

                  {/* Password Underline Input with Permanently Visible Eye Toggle */}
                  <div className="group">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Password
                      </label>
                      {isStudentPortal && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setForgotStep(1);
                            setForgotEmail(email);
                            setError(null);
                            setInfo(null);
                          }}
                          className={`text-xs font-semibold hover:underline cursor-pointer ${theme.accentText}`}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                      <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full bg-transparent pr-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        className="relative z-10 p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-950 transition-colors cursor-pointer select-none shrink-0"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="w-4 h-4 stroke-[2.2]" />
                        ) : (
                          <Eye className="w-4 h-4 stroke-[2.2]" />
                        )}
                      </button>
                      <span
                        className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                      />
                    </div>
                  </div>

                  {/* Pill CTA Button */}
                  <div className="pt-2 space-y-4">
                    <button
                      type="submit"
                      disabled={busy}
                      className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {busy ? 'Signing In...' : `Sign In to ${theme.code}`}
                    </button>

                    {isStudentPortal && (
                      <p className="text-center text-xs text-slate-500">
                        New MCT student?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className={`font-bold hover:underline cursor-pointer ${theme.accentText}`}
                        >
                          Create your account
                        </button>
                      </p>
                    )}
                  </div>
                </form>
              )}

              {/* ==================== STEP-BY-STEP STUDENT SIGN UP ==================== */}
              {isStudentPortal && mode === 'signup' && (
                <form onSubmit={handleNextSignupStep} className="space-y-5 overflow-hidden">
                  {/* Smooth 3-Step Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold ${theme.accentText}`}>
                        Step {signupStep} of 3
                      </span>
                      <span className="text-slate-500 font-medium">
                        {signupStep === 1 && 'Registration Number'}
                        {signupStep === 2 && 'Email Address'}
                        {signupStep === 3 && 'Phone & Password'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-400 ease-out ${theme.underlineBar}`}
                        style={{ width: `${(signupStep / 3) * 100}%` }}
                      />
                    </div>
                  </div>

                  <div
                    key={signupStep}
                    className={
                      stepDir === 'forward' ? 'animate-step-forward' : 'animate-step-back'
                    }
                  >
                    {signupStep === 1 && (
                      <div className="space-y-4 py-1">
                        <div>
                          <h2 className="text-base font-extrabold text-slate-900">
                            What is your MCT Registration Number?
                          </h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Enter your official Registration Number to begin.
                          </p>
                        </div>

                        <div className="group pt-1">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Registration Number
                          </label>
                          <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                            <Hash className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                            <input
                              type="text"
                              required
                              autoFocus
                              value={regNo}
                              onChange={(e) => setRegNo(e.target.value)}
                              placeholder="e.g. 2025030221234"
                              className="w-full bg-transparent text-base font-mono font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
                            />
                            <span
                              className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {signupStep === 2 && (
                      <div className="space-y-4 py-1">
                        {/* Verified Student Identity Pill Card */}
                        <div className={`p-3.5 rounded-2xl border flex items-start gap-3 ${theme.accentSoftBg} ${theme.accentSoftBorder}`}>
                          <div
                            className="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0 mt-0.5"
                            style={{ background: 'var(--mct-grad-btn)' }}
                          >
                            <User className="w-4 h-4" />
                          </div>
                          <div className="text-xs">
                            <div className={`font-bold ${theme.accentText}`}>Student Verified</div>
                            <div className="text-slate-900 font-extrabold text-sm mt-0.5">
                              {fullName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">{regNo}</div>
                          </div>
                        </div>

                        <div className="group pt-1">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Personal Email Address
                          </label>
                          <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                            <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                            <input
                              type="email"
                              required
                              autoFocus
                              value={signupEmail}
                              onChange={(e) => setSignupEmail(e.target.value)}
                              placeholder="student@gmail.com"
                              className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                            />
                            <span
                              className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                            />
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1.5">
                            We will send a 5-minute 6-digit verification code to this address.
                          </p>
                        </div>
                      </div>
                    )}

                    {signupStep === 3 && (
                      <div className="space-y-4 py-1">
                        <div className="group">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            WhatsApp / Phone Number
                          </label>
                          <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                            <Phone className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                            <input
                              type="tel"
                              autoFocus
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="080..."
                              className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                            />
                            <span
                              className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                            />
                          </div>
                        </div>

                        <div className="group">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Create Password <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                            <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                            <input
                              type={showSignupPassword ? 'text' : 'password'}
                              required
                              minLength={6}
                              value={signupPassword}
                              onChange={(e) => setSignupPassword(e.target.value)}
                              placeholder="Minimum 6 characters"
                              className="w-full bg-transparent pr-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => setShowSignupPassword((prev) => !prev)}
                              aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                              className="relative z-10 p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-950 transition-colors cursor-pointer select-none shrink-0"
                            >
                              {showSignupPassword ? (
                                <EyeOff className="w-4 h-4 stroke-[2.2]" />
                              ) : (
                                <Eye className="w-4 h-4 stroke-[2.2]" />
                              )}
                            </button>
                            <span
                              className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step Navigation Buttons */}
                  <div className="flex items-center gap-2.5 pt-2">
                    {signupStep > 1 && (
                      <button
                        type="button"
                        onClick={handlePrevSignupStep}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold transition cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className={`flex-1 py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
                    >
                      {signupStep === 1 ? (
                        <>
                          {busy ? 'Verifying Reg Number...' : 'Continue'}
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
                          {busy ? 'Creating Account...' : 'Review Device Policy'}
                        </>
                      )}
                    </button>
                  </div>

                  {signupStep === 1 && (
                    <p className="text-center text-xs text-slate-500 pt-1">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className={`font-bold hover:underline cursor-pointer ${theme.accentText}`}
                      >
                        Sign In
                      </button>
                    </p>
                  )}
                </form>
              )}

              {/* ==================== DEDICATED STUDENT INSTRUCTIONS & ANTI-PROXY POLICY ==================== */}
              {isStudentPortal && mode === 'policy' && (
                <div className="space-y-4 animate-step-forward">
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-xs text-slate-600 leading-relaxed">
                    <div className="flex items-start gap-2.5">
                      <span className={`font-mono font-extrabold ${theme.accentText}`}>1.</span>
                      <p>
                        <strong className="text-slate-900">
                          Strict 1-Device-to-1-Account Binding:
                        </strong>{' '}
                        Once verified, your MCT AS account is permanently bound to this device (
                        <span className={`font-semibold ${theme.accentText}`}>
                          {fp?.label || 'This Device'}
                        </span>
                        , ID{' '}
                        <span className={`font-mono font-semibold ${theme.accentText}`}>
                          {fp?.shortId || '...'}
                        </span>
                        ). Your device details will be registered with your Course Rep.
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className={`font-mono font-extrabold ${theme.accentText}`}>2.</span>
                      <p>
                        <strong className="text-rose-600">
                          Zero Proxy Attendance (6-Hour Lockout):
                        </strong>{' '}
                        Do not sign into another student's account on your phone — even in
                        Incognito/Private mode. Any second-account attempt immediately rejects
                        login, logs out all sessions on this device, and locks the bound account
                        for <strong>6 hours</strong>.
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className={`font-mono font-extrabold ${theme.accentText}`}>3.</span>
                      <p>
                        <strong className="text-slate-900">
                          Geofenced & Active Class Window:
                        </strong>{' '}
                        Attendance check-in (online or offline cached) is only valid while your
                        Course Rep has turned the class window ON and you are inside the lecture
                        hall.
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className={`font-mono font-extrabold ${theme.accentText}`}>4.</span>
                      <p>
                        <strong className="text-slate-900">Lost or Damaged Phone:</strong> Contact
                        your Course Rep for an Emergency Device Reset.
                      </p>
                    </div>
                  </div>

                  <label className={`flex items-start gap-3 p-3.5 rounded-2xl border text-xs text-slate-700 cursor-pointer ${theme.accentSoftBg} ${theme.accentSoftBorder}`}>
                    <input
                      type="checkbox"
                      checked={policyAccepted}
                      onChange={(e) => setPolicyAccepted(e.target.checked)}
                      style={{ accentColor: 'var(--mct-primary)' }}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 shrink-0"
                    />
                    <span className="font-medium leading-relaxed">
                      I have read and agree to the MCT AS Student Portal Instructions and
                      Anti-Proxy Device Policy, and consent to registering this device with my
                      Course Rep.
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={!policyAccepted}
                    onClick={handleAcceptPolicy}
                    className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
                  >
                    Agree & Verify Email Code
                  </button>
                </div>
              )}

              {/* ==================== 6-BOX -> 6-PETAL MORPHING OTP VERIFICATION ==================== */}
              {isStudentPortal && mode === 'verify' && (
                <div className="pt-1 animate-step-forward">
                  <MorphingOtpVerifier
                    portal={portal}
                    email={signupEmail}
                    secondsLeft={secondsLeft}
                    resending={resending}
                    onVerifyCode={handleVerifySignupCode}
                    onResendCode={handleResendOtp}
                    onVerifiedComplete={handleVerifiedSignupComplete}
                    onBack={() => switchMode('login')}
                    ctaLabel="Confirm Code & Activate"
                    verifiedTitle="You're verified"
                    verifiedSubtitle="Your email is confirmed and this device is now linked."
                  />
                </div>
              )}

              {/* ==================== FORGOT PASSWORD (Underline Inputs + 6-Petal OTP Verifier) ==================== */}
              {isStudentPortal && mode === 'forgot' && (
                <div className="space-y-5 animate-step-forward">
                  {forgotStep === 1 && (
                    <form onSubmit={handleForgotSendCode} className="space-y-5">
                      <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                        <KeyRound className={`w-5 h-5 shrink-0 ${theme.accentText}`} />
                        <span>
                          Resetting your password will <strong>not unlink</strong> your registered
                          phone.
                        </span>
                      </div>

                      <div className="group">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Registered Email Address
                        </label>
                        <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                          <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                          <input
                            type="email"
                            required
                            autoFocus
                            value={forgotEmail}
                            onChange={(e) => setForgotEmail(e.target.value)}
                            placeholder="student@gmail.com"
                            className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                          />
                          <span
                            className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-50 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
                      >
                        {busy ? 'Sending Reset Code...' : 'Send 5-Minute Reset Code'}
                      </button>

                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="w-full text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </form>
                  )}

                  {forgotStep === 2 && (
                    <form onSubmit={handleForgotPasswordNext} className="space-y-5">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          Choose a New Password
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Next, you will enter the 6-digit code sent to{' '}
                          <strong className="text-slate-700">{forgotEmail}</strong>.
                        </p>
                      </div>

                      <div className="group">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          New Password
                        </label>
                        <div className="relative flex items-center border-b-2 border-slate-200 pb-2">
                          <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-slate-800 transition-colors shrink-0 mr-3" />
                          <input
                            type={showForgotPass ? 'text' : 'password'}
                            required
                            autoFocus
                            minLength={6}
                            value={forgotNewPass}
                            onChange={(e) => setForgotNewPass(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="w-full bg-transparent pr-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => setShowForgotPass((p) => !p)}
                            aria-label={showForgotPass ? 'Hide password' : 'Show password'}
                            className="relative z-10 p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-950 transition-colors cursor-pointer select-none shrink-0"
                          >
                            {showForgotPass ? (
                              <EyeOff className="w-4 h-4 stroke-[2.2]" />
                            ) : (
                              <Eye className="w-4 h-4 stroke-[2.2]" />
                            )}
                          </button>
                          <span
                            className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 group-focus-within:scale-x-100 transition-transform duration-300 ${theme.underlineBar}`}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setForgotStep(1)}
                          className="inline-flex items-center justify-center gap-1.5 px-5 py-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold transition cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          Back
                        </button>
                        <button
                          type="submit"
                          className={`flex-1 py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
                        >
                          Enter 6-Digit Code
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </form>
                  )}

                  {forgotStep === 3 && (
                    <MorphingOtpVerifier
                      portal={portal}
                      email={forgotEmail}
                      secondsLeft={forgotSecondsLeft}
                      resending={forgotResending}
                      onVerifyCode={handleVerifyForgotCode}
                      onResendCode={handleResendForgotCode}
                      onVerifiedComplete={handleForgotVerifiedComplete}
                      onBack={() => setForgotStep(2)}
                      backLabel="Change Password"
                      ctaLabel="Confirm Reset Code"
                      verifiedTitle="Password updated"
                      verifiedSubtitle="Your new password is active and your phone remains linked."
                    />
                  )}
                </div>
              )}
            </div>

            {/* Mobile/Tablet Compact Footer Device Indicator */}
            <div className="lg:hidden mt-8 pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
              <span className="truncate">{fp ? fp.label : 'Detecting device...'}</span>
              <span className="font-mono font-semibold text-slate-500">
                {theme.code} • 24h Session
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
