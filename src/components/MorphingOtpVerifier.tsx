import React, { useEffect, useRef, useState } from 'react';
import { Clock, Mail, RefreshCw } from 'lucide-react';
import type { PortalKind } from '../lib/api';
import { PORTAL_WAVE_THEMES } from './MorphingWaveHeader';

export type OtpAnimPhase = 'input' | 'verifying' | 'error' | 'verified';

interface MorphingOtpVerifierProps {
  portal: PortalKind;
  email: string;
  secondsLeft: number;
  resending?: boolean;
  onVerifyCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onResendCode?: () => Promise<void> | void;
  onVerifiedComplete: () => void;
  onBack?: () => void;
  backLabel?: string;
  ctaLabel?: string;
  verifiedTitle?: string;
  verifiedSubtitle?: string;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

/**
 * Generates a 12-lobe smooth scalloped seal SVG path centered at (50, 50)
 */
function buildScallopedBadgePath(cx = 50, cy = 50, outerR = 45, innerR = 39, lobes = 12): string {
  const totalPts = lobes * 2;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < totalPts; i++) {
    const angle = (i * Math.PI) / lobes - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    });
  }
  let d = '';
  for (let i = 0; i < totalPts; i++) {
    const prev = pts[(i - 1 + totalPts) % totalPts];
    const curr = pts[i];
    const next = pts[(i + 1) % totalPts];
    const mid1 = { x: (prev.x + curr.x) / 2, y: (prev.y + curr.y) / 2 };
    const mid2 = { x: (curr.x + next.x) / 2, y: (curr.y + next.y) / 2 };
    if (i === 0) {
      d += `M ${mid1.x.toFixed(2)} ${mid1.y.toFixed(2)} `;
    }
    d += `Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${mid2.x.toFixed(2)} ${mid2.y.toFixed(2)} `;
  }
  return `${d}Z`;
}

const SCALLOP_PATH = buildScallopedBadgePath();

export const MorphingOtpVerifier: React.FC<MorphingOtpVerifierProps> = ({
  portal,
  email,
  secondsLeft,
  resending = false,
  onVerifyCode,
  onResendCode,
  onVerifiedComplete,
  onBack,
  backLabel = 'Back to Sign In',
  ctaLabel = 'Verify Code',
  verifiedTitle = "You're verified",
  verifiedSubtitle = 'Your email and device are confirmed.',
}) => {
  const theme = PORTAL_WAVE_THEMES[portal];
  const [digits, setDigits] = useState('');
  const [phase, setPhase] = useState<OtpAnimPhase>('input');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const isExpired = secondsLeft <= 0 && phase !== 'verified';

  const focusOtpInput = () => {
    if (phase === 'input' && !isExpired) {
      inputRef.current?.focus();
    }
  };

  useEffect(() => {
    if (phase === 'input' && !isExpired) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 160);
      return () => window.clearTimeout(t);
    }
  }, [phase, isExpired]);

  const triggerVerify = async (codeToVerify: string) => {
    if (submittingRef.current || codeToVerify.length !== 6) return;
    if (secondsLeft <= 0) {
      setErrorMsg('That code has expired (5-minute limit). Tap Resend Code below.');
      setPhase('error');
      window.setTimeout(() => {
        setDigits('');
        setPhase('input');
      }, 650);
      return;
    }

    submittingRef.current = true;
    setErrorMsg(null);
    setPhase('verifying');

    // Minimum 900ms petal spin so the 6-box -> 6-petal radial animation always shines smoothly
    const startedAt = Date.now();
    let result: { ok: boolean; error?: string };
    try {
      result = await onVerifyCode(codeToVerify);
    } catch {
      result = { ok: false, error: 'Network error. Please check your connection and try again.' };
    }

    const elapsed = Date.now() - startedAt;
    if (elapsed < 920) {
      await new Promise((r) => window.setTimeout(r, 920 - elapsed));
    }

    if (result.ok) {
      setPhase('verified');
      submittingRef.current = false;
    } else {
      setErrorMsg(result.error || "That code isn't right.");
      setPhase('error');
      window.setTimeout(() => {
        setDigits('');
        setPhase('input');
        submittingRef.current = false;
      }, 680);
    }
  };

  const handleDigitsChange = (raw: string) => {
    if (phase !== 'input' || isExpired) return;
    const cleaned = raw.replace(/\D/g, '').slice(0, 6);
    setDigits(cleaned);
    if (cleaned.length < 6 && errorMsg) {
      setErrorMsg(null);
    }
    if (cleaned.length === 6) {
      // Brief 130ms beat so user sees 6th digit slot-flip in before boxes morph into 6 petals
      window.setTimeout(() => {
        void triggerVerify(cleaned);
      }, 130);
    }
  };

  // Auto-advance shortly after blooming the verified checkmark badge (user can also tap button immediately)
  useEffect(() => {
    if (phase !== 'verified') return;
    const timer = window.setTimeout(() => {
      onVerifiedComplete();
    }, 1550);
    return () => window.clearTimeout(timer);
  }, [phase, onVerifiedComplete]);

  const handleResend = async () => {
    if (!onResendCode || resending) return;
    setErrorMsg(null);
    setDigits('');
    setPhase('input');
    await onResendCode();
    window.setTimeout(() => inputRef.current?.focus(), 100);
  };

  // Dynamic Header Copy synchronized with animation phase (exact Video 2 flow)
  const headerTitle =
    phase === 'verifying'
      ? 'Checking your code'
      : phase === 'verified'
      ? verifiedTitle
      : phase === 'error' || errorMsg
      ? "Let's try again"
      : 'Check your email';

  const headerSub =
    phase === 'verifying'
      ? 'Verifying your 6-digit code and authenticating this device...'
      : phase === 'verified'
      ? verifiedSubtitle
      : phase === 'error' || errorMsg
      ? errorMsg || "That code isn't right."
      : `Enter the 6-digit code sent to ${email}`;

  return (
    <div className="space-y-5 text-center select-none">
      {/* Top 3D-Styled Gradient Envelope Icon & Dynamic Status Copy */}
      <div className="space-y-2.5">
        {phase !== 'verified' && (
          <div className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center shadow-md border border-slate-100 relative overflow-hidden"
            style={{
              background: `linear-gradient(135deg, ${theme.gradMid}18 0%, ${theme.gradEnd}2e 100%)`,
            }}
          >
            <Mail className={`w-7 h-7 ${theme.accentText}`} />
          </div>
        )}

        <div key={headerTitle} className="space-y-1 animate-step-forward">
          <h2
            className={`text-xl font-extrabold tracking-tight ${
              phase === 'error' || errorMsg ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {headerTitle}
          </h2>
          <p
            className={`text-xs sm:text-[13px] leading-relaxed max-w-xs mx-auto ${
              phase === 'error' || errorMsg ? 'text-rose-500 font-medium' : 'text-slate-500'
            }`}
          >
            {headerSub}
          </p>
        </div>
      </div>

      {/* 5-Minute Live Countdown Pill */}
      {phase !== 'verified' && (
        <div className="flex justify-center">
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-mono font-semibold border transition-colors ${
              secondsLeft > 0
                ? `${theme.accentSoftBg} ${theme.accentSoftBorder} ${theme.accentText}`
                : 'bg-rose-50 border-rose-200 text-rose-600'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {secondsLeft > 0
              ? `Expires in ${formatCountdown(secondsLeft)}`
              : 'Code expired (5-minute limit)'}
          </div>
        </div>
      )}

      {/* THE MORPHING STAGE: 6 Digit Boxes <-> 6 Rotating Radial Capsule Petals <-> Scalloped Verified Badge */}
      <div
        onClick={focusOtpInput}
        className={`mct-otp-stage relative h-36 w-full flex items-center justify-center ${
          phase === 'input' && !isExpired ? 'cursor-text' : ''
        } ${phase === 'error' ? 'animate-otp-shake' : ''}`}
      >
        {/* Invisible real numeric input for seamless keyboard, paste & mobile SMS/Email autofill */}
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          disabled={phase !== 'input' || isExpired}
          value={digits}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => handleDigitsChange(e.target.value)}
          aria-label="6-digit verification code"
          className="sr-only"
        />

        {/* Rotor Wrapper: Stationary in input/error, continuous 360° spin in verifying */}
        <div
          className={`relative w-0 h-0 flex items-center justify-center ${
            phase === 'verifying' ? 'animate-petal-rotor' : ''
          }`}
        >
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const char = digits[i] || '';
            const isActiveBox =
              phase === 'input' &&
              focused &&
              !isExpired &&
              (digits.length === i || (digits.length === 6 && i === 5));
            const isPetal = phase === 'verifying';
            const isConverged = phase === 'verified';
            const isError = phase === 'error' || Boolean(errorMsg);

            const transformValue = isPetal
              ? `rotate(${i * 60}deg) translate3d(0px, -28px, 0px)`
              : isConverged
              ? `rotate(${i * 60}deg) translate3d(0px, -4px, 0px) scale(0.25)`
              : `translate3d(calc(${i - 2.5} * var(--otp-step)), 0px, 0px) rotate(0deg)`;

            return (
              <div
                key={i}
                style={{
                  width: isPetal || isConverged ? '15px' : 'var(--otp-box-w)',
                  height: isPetal || isConverged ? '34px' : 'var(--otp-box-h)',
                  borderRadius: isPetal || isConverged ? '9999px' : '14px',
                  transform: transformValue,
                  opacity: isConverged ? 0 : isPetal ? 0.42 + (i / 5) * 0.58 : isExpired ? 0.45 : 1,
                  background: isPetal ? theme.petalBg : isError ? '#fff1f2' : char ? '#f8fafc' : '#ffffff',
                  transition:
                    'transform 500ms cubic-bezier(0.34, 1.38, 0.64, 1), width 420ms ease, height 420ms ease, border-radius 420ms ease, opacity 320ms ease, background-color 250ms ease, border-color 250ms ease, box-shadow 250ms ease',
                }}
                className={`absolute flex items-center justify-center select-none ${
                  isPetal || isConverged
                    ? 'border-0 shadow-md'
                    : isError
                    ? 'border-2 border-rose-400 shadow-xs'
                    : isActiveBox
                    ? 'border-2 border-slate-900 ring-4 ring-slate-900/10 shadow-sm'
                    : char
                    ? 'border-2 border-slate-400 shadow-xs'
                    : 'border-2 border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Slot-Flip Digit */}
                {!isPetal && !isConverged && (
                  <>
                    {char ? (
                      <span
                        key={`${i}-${char}`}
                        className={`font-mono text-xl sm:text-2xl font-extrabold animate-digit-slot ${
                          isError ? 'text-rose-600' : 'text-slate-900'
                        }`}
                      >
                        {char}
                      </span>
                    ) : isActiveBox ? (
                      <span
                        className={`w-0.5 h-6 rounded-full animate-otp-caret ${theme.underlineBar}`}
                      />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-200" />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Scalloped Verified Seal Badge (Blooms from the converging petals!) */}
        {phase === 'verified' && (
          <div className="relative flex items-center justify-center">
            <div
              className="absolute w-24 h-24 rounded-full animate-bloom-ripple pointer-events-none"
              style={{ backgroundColor: `${theme.badgeFill}35` }}
            />
            <svg
              viewBox="0 0 100 100"
              className="w-24 h-24 drop-shadow-lg animate-badge-bloom"
              aria-label="Verified"
            >
              <path d={SCALLOP_PATH} fill={theme.badgeFill} />
              <path
                d="M 33 51 L 45 63 L 68 38"
                fill="none"
                stroke="#ffffff"
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-check-stroke"
              />
            </svg>
          </div>
        )}
      </div>

      {/* Action Buttons & Resend Row */}
      {phase === 'verified' ? (
        <button
          type="button"
          onClick={onVerifiedComplete}
          className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
        >
          Continue
        </button>
      ) : (
        <div className="space-y-4">
          <button
            type="button"
            disabled={phase === 'verifying' || digits.length !== 6 || isExpired}
            onClick={() => void triggerVerify(digits)}
            className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
          >
            {phase === 'verifying' ? 'Checking your code...' : ctaLabel}
          </button>

          <div className="flex items-center justify-between text-xs pt-1 px-1">
            {onResendCode ? (
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={resending || phase === 'verifying'}
                className={`inline-flex items-center gap-1.5 font-semibold hover:underline disabled:opacity-50 cursor-pointer ${theme.accentText}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                {resending ? 'Sending new code...' : 'Resend Code (5 min)'}
              </button>
            ) : (
              <span />
            )}

            {onBack && (
              <button
                type="button"
                onClick={onBack}
                disabled={phase === 'verifying'}
                className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
              >
                {backLabel}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
