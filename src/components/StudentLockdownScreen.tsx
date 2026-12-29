import React, { useEffect, useState } from 'react';
import { Clock, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import type { PortalLockdownStatus } from '../types';
import { AnimatedMctLogo } from './AnimatedMctLogo';

interface StudentLockdownScreenProps {
  status: PortalLockdownStatus;
  onRecheck: () => Promise<void>;
}

function formatRemainingCountdown(targetIso: string | null): {
  active: boolean;
  hh: string;
  mm: string;
  ss: string;
  formattedUntil: string;
} {
  if (!targetIso) {
    return { active: false, hh: '00', mm: '00', ss: '00', formattedUntil: '' };
  }
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { active: false, hh: '00', mm: '00', ss: '00', formattedUntil: '' };
  }
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return {
    active: diffSec > 0,
    hh: String(hours).padStart(2, '0'),
    mm: String(mins).padStart(2, '0'),
    ss: String(secs).padStart(2, '0'),
    formattedUntil: new Date(targetMs).toLocaleString('en-GB', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

export const StudentLockdownScreen: React.FC<StudentLockdownScreenProps> = ({
  status,
  onRecheck,
}) => {
  const [checking, setChecking] = useState(false);
  const [countdown, setCountdown] = useState(() =>
    formatRemainingCountdown(status.student_lockdown_until)
  );

  useEffect(() => {
    if (!status.student_lockdown_until) {
      setCountdown({ active: false, hh: '00', mm: '00', ss: '00', formattedUntil: '' });
      return;
    }

    let triggeredEndRecheck = false;
    const tick = () => {
      const next = formatRemainingCountdown(status.student_lockdown_until);
      setCountdown(next);
      if (!next.active && !triggeredEndRecheck) {
        triggeredEndRecheck = true;
        void onRecheck();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [status.student_lockdown_until, onRecheck]);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      await onRecheck();
    } finally {
      window.setTimeout(() => setChecking(false), 400);
    }
  };

  return (
    <div
      className="min-h-[100dvh] w-full bg-[#030712] text-slate-100 flex flex-col items-center justify-center p-5 sm:p-8 relative overflow-hidden"
      style={{
        backgroundColor: '#030712',
        backgroundImage:
          'radial-gradient(circle at 50% 35%, rgba(244, 63, 94, 0.14) 0%, rgba(245, 158, 11, 0.06) 35%, rgba(3, 7, 18, 0) 68%)',
      }}
    >
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-slate-900/95 border border-rose-500/25 shadow-2xl p-6 sm:p-8 text-center space-y-6 animate-step-forward">
        {/* Animated MCT AS Logo + Lock Emblem */}
        <div className="flex flex-col items-center space-y-3">
          <div className="relative">
            <AnimatedMctLogo portal="student" className="w-20 h-20" />
            <div className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-rose-600 border-2 border-slate-900 flex items-center justify-center shadow-lg">
              <Lock className="w-4 h-4 text-white" />
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
            <ShieldAlert className="w-3.5 h-3.5" />
            MCT AS Portal Temporarily Locked
          </div>
        </div>

        {/* Admin's Exact Custom Shutdown Message */}
        <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-5 text-left space-y-2">
          <div className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
            Official Notice
          </div>
          <p className="text-sm sm:text-[15px] text-white font-medium leading-relaxed whitespace-pre-wrap break-words">
            {status.student_lockdown_message || 'The student portal is temporarily unavailable.'}
          </p>
        </div>

        {/* Optional Live Scheduled Auto-Unlock Countdown */}
        {status.student_lockdown_until && countdown.active && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-2">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Clock className="w-3.5 h-3.5" />
              Expected Re-Open Countdown
            </div>
            <div className="flex items-center justify-center gap-2 font-mono">
              <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-amber-500/25">
                <div className="text-xl font-extrabold text-white">{countdown.hh}</div>
                <div className="text-[9px] uppercase text-slate-400">Hrs</div>
              </div>
              <span className="text-amber-400 font-bold text-lg">:</span>
              <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-amber-500/25">
                <div className="text-xl font-extrabold text-white">{countdown.mm}</div>
                <div className="text-[9px] uppercase text-slate-400">Min</div>
              </div>
              <span className="text-amber-400 font-bold text-lg">:</span>
              <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-amber-500/25">
                <div className="text-xl font-extrabold text-white">{countdown.ss}</div>
                <div className="text-[9px] uppercase text-slate-400">Sec</div>
              </div>
            </div>
            <div className="text-[11px] text-amber-200/80">
              Scheduled reopen: {countdown.formattedUntil}
            </div>
          </div>
        )}

        {/* Auto-Resume Indicator & Manual Check Button */}
        <div className="space-y-3 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleManualCheck()}
            className="w-full py-3 rounded-full bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-500 hover:from-emerald-600 hover:to-teal-400 disabled:opacity-60 text-white font-bold text-xs tracking-wide shadow-lg shadow-emerald-950/50 transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking Portal Status...' : 'Check Status Now'}
          </button>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>This screen unlocks automatically once MCT AS is back online.</span>
          </div>

          <p className="text-[11px] text-slate-500 pt-1">
            Need urgent assistance? Contact your Course Rep.
          </p>
        </div>
      </div>
    </div>
  );
};
