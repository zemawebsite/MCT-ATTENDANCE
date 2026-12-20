import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, Cpu, Shield } from 'lucide-react';
import type { PortalKind } from '../lib/api';

export type WaveVariant =
  | 'login'
  | 'signup-1'
  | 'signup-2'
  | 'signup-3'
  | 'policy'
  | 'verify'
  | 'forgot'
  | 'install';

export interface PortalWaveTheme {
  code: string;
  name: string;
  department: string;
  iconSrc: string;
  Icon: typeof Cpu;
  gradStart: string;
  gradMid: string;
  gradEnd: string;
  waveTintA: string;
  waveTintB: string;
  pillBtn: string;
  pillShadow: string;
  underlineBar: string;
  accentText: string;
  accentSoftBg: string;
  accentSoftBorder: string;
  petalBg: string;
  badgeFill: string;
  desktopPanelBg: string;
}

export const PORTAL_WAVE_THEMES: Record<PortalKind, PortalWaveTheme> = {
  student: {
    code: 'MCT AS',
    name: 'Student Portal',
    department: 'Mechatronics Engineering (MCT)',
    iconSrc: `${import.meta.env.BASE_URL}icon-student-192.png?v=3`,
    Icon: Cpu,
    gradStart: '#064e3b',
    gradMid: '#059669',
    gradEnd: '#10b981',
    waveTintA: 'rgba(52, 211, 153, 0.28)',
    waveTintB: 'rgba(167, 243, 208, 0.22)',
    pillBtn:
      'bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-500 hover:from-emerald-600 hover:to-teal-400',
    pillShadow: 'shadow-lg shadow-emerald-600/25',
    underlineBar: 'bg-emerald-600',
    accentText: 'text-emerald-600',
    accentSoftBg: 'bg-emerald-50',
    accentSoftBorder: 'border-emerald-200',
    petalBg: 'linear-gradient(180deg, #34d399 0%, #059669 100%)',
    badgeFill: '#059669',
    desktopPanelBg: 'from-emerald-950 via-emerald-900 to-teal-900',
  },
  cr: {
    code: 'MCT CR',
    name: 'Course Rep Console',
    department: 'Mechatronics Engineering (MCT)',
    iconSrc: `${import.meta.env.BASE_URL}icon-mct-cr-192.png?v=3`,
    Icon: ClipboardList,
    gradStart: '#0c4a6e',
    gradMid: '#0284c7',
    gradEnd: '#0ea5e9',
    waveTintA: 'rgba(56, 189, 248, 0.30)',
    waveTintB: 'rgba(186, 230, 253, 0.22)',
    pillBtn:
      'bg-gradient-to-r from-sky-700 via-sky-600 to-cyan-500 hover:from-sky-600 hover:to-cyan-400',
    pillShadow: 'shadow-lg shadow-sky-600/25',
    underlineBar: 'bg-sky-600',
    accentText: 'text-sky-600',
    accentSoftBg: 'bg-sky-50',
    accentSoftBorder: 'border-sky-200',
    petalBg: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
    badgeFill: '#0284c7',
    desktopPanelBg: 'from-sky-950 via-sky-900 to-cyan-900',
  },
  super_admin: {
    code: 'MCT AD',
    name: 'Super Admin',
    department: 'Mechatronics Engineering (MCT)',
    iconSrc: `${import.meta.env.BASE_URL}icon-mct-ad-192.png?v=3`,
    Icon: Shield,
    gradStart: '#78350f',
    gradMid: '#d97706',
    gradEnd: '#f59e0b',
    waveTintA: 'rgba(251, 191, 36, 0.30)',
    waveTintB: 'rgba(254, 243, 199, 0.22)',
    pillBtn:
      'bg-gradient-to-r from-amber-700 via-amber-600 to-orange-500 hover:from-amber-600 hover:to-orange-400',
    pillShadow: 'shadow-lg shadow-amber-600/25',
    underlineBar: 'bg-amber-600',
    accentText: 'text-amber-600',
    accentSoftBg: 'bg-amber-50',
    accentSoftBorder: 'border-amber-200',
    petalBg: 'linear-gradient(180deg, #fbbf24 0%, #d97706 100%)',
    badgeFill: '#d97706',
    desktopPanelBg: 'from-amber-950 via-amber-900 to-orange-950',
  },
};

/**
 * 9 control Y-coordinates across 3 layered Bezier waves (viewBox 0 0 1000 220):
 * [backY0, backC1, backC2, backY1, midY0, midC1, midC2, midY1, frontC1, frontC2, frontY0, frontY1]
 */
const WAVE_PRESETS: Record<WaveVariant, { heightPx: number; pts: number[] }> = {
  login: {
    heightPx: 236,
    pts: [95, 25, 185, 85, 125, 195, 45, 115, 55, 205, 145, 130],
  },
  'signup-1': {
    heightPx: 214,
    pts: [75, 175, 35, 105, 105, 35, 185, 95, 195, 60, 125, 148],
  },
  'signup-2': {
    heightPx: 204,
    pts: [110, 40, 170, 75, 95, 180, 60, 120, 80, 195, 150, 118],
  },
  'signup-3': {
    heightPx: 208,
    pts: [82, 165, 55, 118, 120, 50, 175, 92, 175, 72, 132, 142],
  },
  policy: {
    heightPx: 192,
    pts: [90, 140, 70, 100, 115, 75, 165, 110, 145, 95, 138, 136],
  },
  verify: {
    heightPx: 198,
    pts: [100, 35, 165, 95, 115, 175, 55, 115, 70, 185, 135, 135],
  },
  forgot: {
    heightPx: 210,
    pts: [85, 160, 45, 95, 112, 55, 180, 105, 180, 65, 130, 138],
  },
  install: {
    heightPx: 232,
    pts: [92, 30, 180, 88, 122, 190, 50, 112, 60, 200, 142, 128],
  },
};

function buildWavePaths(p: number[]) {
  const [b0, bc1, bc2, b1, m0, mc1, mc2, m1, fc1, fc2, f0, f1] = p;
  const back = `M 0 ${b0.toFixed(1)} C 320 ${bc1.toFixed(1)}, 680 ${bc2.toFixed(1)}, 1000 ${b1.toFixed(1)} L 1000 220 L 0 220 Z`;
  const mid = `M 0 ${m0.toFixed(1)} C 350 ${mc1.toFixed(1)}, 660 ${mc2.toFixed(1)}, 1000 ${m1.toFixed(1)} L 1000 220 L 0 220 Z`;
  const front = `M 0 ${f0.toFixed(1)} C 340 ${fc1.toFixed(1)}, 670 ${fc2.toFixed(1)}, 1000 ${f1.toFixed(1)} L 1000 220 L 0 220 Z`;
  return { back, mid, front };
}

interface MorphingWaveHeaderProps {
  portal: PortalKind;
  variant: WaveVariant;
  eyebrow?: string;
  headline: string;
  subheadline: string;
  rightBadge?: React.ReactNode;
}

export const MorphingWaveHeader: React.FC<MorphingWaveHeaderProps> = ({
  portal,
  variant,
  eyebrow,
  headline,
  subheadline,
  rightBadge,
}) => {
  const theme = PORTAL_WAVE_THEMES[portal];
  const BrandIcon = theme.Icon;
  const target = WAVE_PRESETS[variant];

  const [pts, setPts] = useState<number[]>(() => target.pts);
  const [heightPx, setHeightPx] = useState<number>(() => target.heightPx);
  const currentRef = useRef<{ pts: number[]; heightPx: number }>({
    pts: target.pts,
    heightPx: target.heightPx,
  });

  useEffect(() => {
    const startPts = [...currentRef.current.pts];
    const startH = currentRef.current.heightPx;
    const endPts = WAVE_PRESETS[variant].pts;
    const endH = WAVE_PRESETS[variant].heightPx;

    const duration = 560;
    const t0 = performance.now();
    let rafId = 0;

    const easeOutBack = (t: number) => {
      const c1 = 1.35;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    };

    const frame = (now: number) => {
      const raw = Math.min(1, (now - t0) / duration);
      const e = easeOutBack(raw);
      const nextPts = startPts.map((s, idx) => s + (endPts[idx] - s) * e);
      const nextH = startH + (endH - startH) * (1 - Math.pow(1 - raw, 3));

      currentRef.current = { pts: nextPts, heightPx: nextH };
      setPts(nextPts);
      setHeightPx(nextH);

      if (raw < 1) {
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [variant]);

  const paths = buildWavePaths(pts);
  const gradId = `mct-wave-grad-${portal}`;

  return (
    <div
      className="relative w-full overflow-hidden select-none shrink-0"
      style={{
        height: `${Math.round(heightPx)}px`,
        background: `linear-gradient(135deg, ${theme.gradStart} 0%, ${theme.gradMid} 58%, ${theme.gradEnd} 100%)`,
      }}
    >
      {/* Subtle decorative light orbs inside gradient header */}
      <div
        className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full blur-2xl opacity-30"
        style={{ background: '#ffffff' }}
      />
      <div
        className="pointer-events-none absolute top-10 -left-10 w-32 h-32 rounded-full blur-2xl opacity-20"
        style={{ background: '#ffffff' }}
      />

      {/* Top Brand Bar + Animated Headline */}
      <div className="relative z-10 px-6 pt-5 sm:px-8 sm:pt-6 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-white/18 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-sm">
              <BrandIcon className="w-5 h-5 text-white" />
            </div>
            <div className="leading-tight">
              <span className="block text-xs font-extrabold tracking-wider uppercase text-white">
                {theme.code}
              </span>
              <span className="block text-[10px] text-white/80 font-medium">
                {eyebrow || theme.name}
              </span>
            </div>
          </div>

          {rightBadge}
        </div>

        <div key={headline} className="mt-4 animate-step-forward">
          <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-white drop-shadow-xs">
            {headline}
          </h1>
          <p className="text-xs sm:text-[13px] text-white/85 mt-0.5 font-medium max-w-sm leading-snug">
            {subheadline}
          </p>
        </div>
      </div>

      {/* Multi-layered Morphing Bezier Waves cutting into clean white sheet */}
      <svg
        viewBox="0 0 1000 220"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 left-0 w-full h-[96px] sm:h-[104px]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.18)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.38)" />
          </linearGradient>
        </defs>
        <path d={paths.back} fill={theme.waveTintA} />
        <path d={paths.mid} fill={`url(#${gradId})`} />
        <path d={paths.front} fill="#ffffff" />
      </svg>
    </div>
  );
};

interface SplashRevealProps {
  portal: PortalKind;
  holdOpen?: boolean;
  onFinished: () => void;
}

/**
 * Video 1 Splash Choreography:
 * 1) Centered logo emblem scales in smoothly on rich portal gradient
 * 2) Logo glides left while brand title ("MCT AS" / "MCT CR" / "MCT AD") expands beside it
 * 3) Curtain lifts smoothly once ready (and session bootstrap finishes)
 */
export const SplashReveal: React.FC<SplashRevealProps> = ({
  portal,
  holdOpen = false,
  onFinished,
}) => {
  const theme = PORTAL_WAVE_THEMES[portal];
  const [expanded, setExpanded] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const tExpand = window.setTimeout(() => setExpanded(true), 460);
    const tMin = window.setTimeout(() => setMinElapsed(true), 1320);
    return () => {
      window.clearTimeout(tExpand);
      window.clearTimeout(tMin);
    };
  }, []);

  useEffect(() => {
    if (!minElapsed || holdOpen) return;
    setExiting(true);
    const tDone = window.setTimeout(() => onFinished(), 380);
    return () => window.clearTimeout(tDone);
  }, [minElapsed, holdOpen, onFinished]);

  return (
    <div
      onClick={() => {
        if (!holdOpen) {
          setExiting(true);
          window.setTimeout(() => onFinished(), 220);
        }
      }}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center px-6 select-none transition-all duration-400 ease-out ${
        exiting ? 'opacity-0 scale-[1.04] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        background: `linear-gradient(145deg, ${theme.gradStart} 0%, ${theme.gradMid} 52%, ${theme.gradEnd} 100%)`,
      }}
    >
      {/* Ambient Radial Halo */}
      <div className="relative flex items-center justify-center">
        <div className="absolute w-44 h-44 rounded-full bg-white/20 blur-3xl animate-splash-glow pointer-events-none" />

        {/* Centered Mark -> Slides Left as Title Expands */}
        <div className="relative z-10 flex items-center justify-center">
          <div className="animate-splash-mark shrink-0">
            <img
              src={theme.iconSrc}
              alt={theme.code}
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-[22px] shadow-2xl border-2 border-white/30 bg-white/10"
            />
          </div>

          <div
            className={`overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              expanded ? 'max-w-[260px] sm:max-w-[300px] opacity-100 ml-4' : 'max-w-0 opacity-0 ml-0'
            }`}
          >
            <div className="whitespace-nowrap pr-1">
              <div className="text-3xl sm:text-4xl font-black tracking-tight text-white drop-shadow-sm">
                {theme.code}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-white/90 tracking-wide">
                {theme.name}
              </div>
              <div className="text-[11px] text-white/75 font-medium mt-0.5">
                {theme.department}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle bottom progress indicator */}
      <div className="absolute bottom-10 flex flex-col items-center gap-2">
        <div className="w-28 h-1 rounded-full bg-white/20 overflow-hidden">
          <div
            className={`h-full rounded-full bg-white transition-all duration-1000 ease-out ${
              expanded ? 'w-full' : 'w-1/4'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
