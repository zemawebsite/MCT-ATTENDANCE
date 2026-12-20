import React, { useId, useState } from 'react';
import type { PortalKind } from '../lib/api';

interface AnimatedMctLogoProps {
  portal: PortalKind;
  className?: string;
  /** True when placed directly on a light/white card before the dark icon tile builds up */
  onLightSurface?: boolean;
  /** Allow replaying the 5-stage logo build-up when tapped/clicked */
  replayOnClick?: boolean;
}

const LOGO_PALETTE: Record<
  PortalKind,
  {
    bgStart: string;
    bgEnd: string;
    ringStart: string;
    ringEnd: string;
    tick: string;
    tickOnLight: string;
    glow: string;
    letters: string[];
    letterXs: number[];
    lightInitialText: string;
  }
> = {
  student: {
    bgStart: '#0b1120',
    bgEnd: '#064e3b',
    ringStart: '#34d399',
    ringEnd: '#38bdf8',
    tick: '#34d399',
    tickOnLight: '#059669',
    glow: 'rgba(52, 211, 153, 0.35)',
    letters: ['M', 'C', 'T', 'A', 'S'],
    letterXs: [132, 192, 244, 322, 376],
    lightInitialText: '#064e3b',
  },
  cr: {
    bgStart: '#0b1120',
    bgEnd: '#0c4a6e',
    ringStart: '#38bdf8',
    ringEnd: '#a5b4fc',
    tick: '#38bdf8',
    tickOnLight: '#0284c7',
    glow: 'rgba(56, 189, 248, 0.35)',
    letters: ['M', 'C', 'T', 'C', 'R'],
    letterXs: [132, 192, 244, 322, 376],
    lightInitialText: '#0c4a6e',
  },
  super_admin: {
    bgStart: '#0b1120',
    bgEnd: '#451a03',
    ringStart: '#fbbf24',
    ringEnd: '#fb923c',
    tick: '#fbbf24',
    tickOnLight: '#d97706',
    glow: 'rgba(251, 191, 36, 0.35)',
    letters: ['M', 'C', 'T', 'A', 'D'],
    letterXs: [130, 190, 242, 320, 376],
    lightInitialText: '#78350f',
  },
};

const LETTER_ANIMS = [
  'mctLetterRise',
  'mctLetterDrop',
  'mctLetterSlideLeft',
  'mctLetterFlipIn',
  'mctLetterSlideRight',
];

/**
 * High-Contrast 5-Stage Choreographed Vector MCT App Logo:
 *  1) 0ms-380ms: Luminous dot bounces in against dimmed stage pad
 *  2) 300ms-720ms: Dot draws out into checkmark ("tick a good")
 *  3) 640ms-1100ms: High-luminance gradient circle sweeps 360° around the tick
 *  4) 950ms-1360ms: Letters (M-C-T A-S / C-R / A-D) enter with distinct transitions
 *  5) 1340ms-1780ms: Rich dark rounded-square icon background builds up behind them
 */
export const AnimatedMctLogo: React.FC<AnimatedMctLogoProps> = ({
  portal,
  className = 'w-20 h-20',
  onLightSurface = false,
  replayOnClick = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const [playKey, setPlayKey] = useState(0);
  const pal = LOGO_PALETTE[portal];

  const bgGradId = `mct-bg-${portal}-${uid}`;
  const ringGradId = `mct-ring-${portal}-${uid}`;
  const activeTickColor = onLightSurface ? pal.tickOnLight : pal.tick;

  return (
    <div
      key={playKey}
      onClick={
        replayOnClick
          ? (e) => {
              e.stopPropagation();
              setPlayKey((k) => k + 1);
            }
          : undefined
      }
      title={replayOnClick ? 'Tap to replay logo animation' : undefined}
      className={`inline-flex items-center justify-center select-none shrink-0 ${
        replayOnClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      <svg
        viewBox="0 0 512 512"
        className="w-full h-full overflow-visible"
        style={{
          filter: onLightSurface
            ? 'drop-shadow(0 6px 16px rgba(15, 23, 42, 0.14))'
            : `drop-shadow(0 8px 22px rgba(2, 6, 23, 0.65))`,
        }}
        role="img"
        aria-label={`MCT ${portal === 'student' ? 'AS' : portal === 'cr' ? 'CR' : 'AD'} Logo`}
      >
        <defs>
          <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={pal.bgStart} />
            <stop offset="100%" stopColor={pal.bgEnd} />
          </linearGradient>
          <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={pal.ringStart} />
            <stop offset="100%" stopColor={pal.ringEnd} />
          </linearGradient>
        </defs>

        {/* Subtle dimmed pre-stage silhouette so Stages 1-4 always have crisp separation on any backdrop */}
        <rect
          x="0"
          y="0"
          width="512"
          height="512"
          rx="112"
          fill={onLightSurface ? 'rgba(15, 23, 42, 0.05)' : 'rgba(2, 6, 23, 0.52)'}
          stroke={onLightSurface ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.10)'}
          strokeWidth="4"
        />

        {/* STAGE 5: Rounded-Square Dark Gradient Background builds up LAST (1340ms -> 1780ms) */}
        <rect
          x="0"
          y="0"
          width="512"
          height="512"
          rx="112"
          fill={`url(#${bgGradId})`}
          stroke="rgba(255, 255, 255, 0.24)"
          strokeWidth="7"
          style={{
            transformOrigin: '256px 256px',
            animation: 'mctLogoBgBuildUp 440ms cubic-bezier(0.34, 1.45, 0.64, 1) 1340ms both',
          }}
        />

        {/* STAGE 3: High-Luminance Gradient Circle Ring sweeps around the tick (640ms -> 1100ms) */}
        <circle
          cx="256"
          cy="204"
          r="102"
          fill="none"
          stroke={`url(#${ringGradId})`}
          strokeWidth="24"
          strokeLinecap="round"
          style={{
            transformOrigin: '256px 204px',
            strokeDasharray: 645,
            strokeDashoffset: 645,
            filter: `drop-shadow(0 0 10px ${pal.glow})`,
            animation: 'mctLogoCircleSweep 480ms cubic-bezier(0.22, 1, 0.36, 1) 640ms both',
          }}
        />

        {/* STAGE 2: Bold Rounded Checkmark ("Tick a good", 300ms -> 720ms) */}
        <path
          d="M 208 206 L 241 239 L 307 171"
          fill="none"
          stroke={activeTickColor}
          strokeWidth="27"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            transformOrigin: '256px 205px',
            strokeDasharray: 150,
            strokeDashoffset: 150,
            filter: `drop-shadow(0 0 10px ${pal.glow})`,
            animation: 'mctLogoTickDraw 420ms cubic-bezier(0.34, 1.56, 0.64, 1) 300ms both',
          }}
        />

        {/* STAGE 1: Bouncing Dot lands at checkmark start (0ms -> 380ms) */}
        <circle
          cx="208"
          cy="206"
          r="18"
          fill={activeTickColor}
          style={{
            transformOrigin: '208px 206px',
            filter: `drop-shadow(0 0 12px ${pal.glow})`,
            animation: 'mctLogoDotBounce 390ms cubic-bezier(0.22, 1, 0.36, 1) 0ms both',
          }}
        />

        {/* STAGE 4: Individual Letters enter with distinct transitions (950ms + stagger) */}
        {pal.letters.map((ch, idx) => {
          const xPos = pal.letterXs[idx];
          const animName = LETTER_ANIMS[idx % LETTER_ANIMS.length];
          const delayMs = 950 + idx * 68;
          const initialColor = onLightSurface ? pal.lightInitialText : '#f8fafc';

          return (
            <g
              key={`${ch}-${idx}`}
              style={{
                transformOrigin: `${xPos}px 385px`,
                animation: `${animName} 340ms cubic-bezier(0.34, 1.56, 0.64, 1) ${delayMs}ms both`,
              }}
            >
              <text
                x={xPos}
                y="406"
                textAnchor="middle"
                fontFamily="Segoe UI, system-ui, -apple-system, sans-serif"
                fontWeight="800"
                fontSize="74"
                style={
                  {
                    '--mct-letter-initial': initialColor,
                    fill: initialColor,
                    animation: onLightSurface
                      ? 'mctLogoLetterToWhite 320ms ease-out 1360ms forwards'
                      : undefined,
                  } as React.CSSProperties
                }
              >
                {ch}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
