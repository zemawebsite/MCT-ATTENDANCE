import React, { useId, useState } from 'react';
import type { PortalKind } from '../lib/api';

interface AnimatedMctLogoProps {
  portal: PortalKind;
  className?: string;
  /** True when placed on a light/white card so letters start tinted before dark background builds up */
  onLightSurface?: boolean;
  /** Allow replaying the 5-stage logo build-up when tapped/clicked */
  replayOnClick?: boolean;
}

const LOGO_PALETTE: Record<
  PortalKind,
  {
    bgStart: string;
    bgEnd: string;
    borderStroke: string;
    ringStart: string;
    ringEnd: string;
    tick: string;
    letters: string[];
    letterXs: number[];
    lightInitialText: string;
  }
> = {
  student: {
    bgStart: '#071120',
    bgEnd: '#063b2d',
    borderStroke: 'rgba(52, 211, 153, 0.45)',
    ringStart: '#34d399',
    ringEnd: '#38bdf8',
    tick: '#6ee7b7',
    letters: ['M', 'C', 'T', 'A', 'S'],
    letterXs: [132, 192, 244, 322, 376],
    lightInitialText: '#065f46',
  },
  cr: {
    bgStart: '#071120',
    bgEnd: '#0a3652',
    borderStroke: 'rgba(56, 189, 248, 0.45)',
    ringStart: '#7dd3fc',
    ringEnd: '#818cf8',
    tick: '#38bdf8',
    letters: ['M', 'C', 'T', 'C', 'R'],
    letterXs: [132, 192, 244, 322, 376],
    lightInitialText: '#075985',
  },
  super_admin: {
    bgStart: '#090d16',
    bgEnd: '#361704',
    borderStroke: 'rgba(251, 191, 36, 0.45)',
    ringStart: '#fcd34d',
    ringEnd: '#fb923c',
    tick: '#fbbf24',
    letters: ['M', 'C', 'T', 'A', 'D'],
    letterXs: [130, 190, 242, 320, 376],
    lightInitialText: '#92400e',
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
 * 5-Stage Choreographed Vector MCT App Logo (High-Contrast Dimmed Backdrop Tuning):
 *  1) 0ms-380ms: Luminous dot bounces in
 *  2) 300ms-720ms: Dot draws out into checkmark ("tick a good")
 *  3) 640ms-1120ms: Luminous gradient circle sweeps 360° around the tick
 *  4) 960ms-1380ms: Letters (M-C-T A-S / C-R / A-D) enter with distinct transitions
 *  5) 1360ms-1800ms: Dimmed dark-tinted rounded-square badge background builds up cleanly behind them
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
        className="w-full h-full overflow-visible drop-shadow-2xl"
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

        {/* STAGE 5: Dimmed Dark Gradient Rounded-Square Badge Background builds up LAST (1360ms -> 1800ms) */}
        <rect
          x="0"
          y="0"
          width="512"
          height="512"
          rx="112"
          fill={`url(#${bgGradId})`}
          stroke={pal.borderStroke}
          strokeWidth="10"
          style={{
            transformOrigin: '256px 256px',
            animation: 'mctLogoBgBuildUp 440ms cubic-bezier(0.34, 1.45, 0.64, 1) 1360ms both',
          }}
        />

        {/* Foreground Group with subtle dark contrast shadow so strokes never fight with any surface */}
        <g style={{ filter: 'drop-shadow(0px 4px 10px rgba(0, 0, 0, 0.55))' }}>
          {/* STAGE 3: Luminous Gradient Circle Ring sweeps around the tick (640ms -> 1120ms) */}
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
              animation: 'mctLogoCircleSweep 480ms cubic-bezier(0.22, 1, 0.36, 1) 640ms both',
            }}
          />

          {/* STAGE 2: Bold Luminous Checkmark ("Tick a good", 300ms -> 720ms) */}
          <path
            d="M 208 206 L 241 239 L 307 171"
            fill="none"
            stroke={pal.tick}
            strokeWidth="26"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              transformOrigin: '256px 205px',
              strokeDasharray: 150,
              strokeDashoffset: 150,
              animation: 'mctLogoTickDraw 420ms cubic-bezier(0.34, 1.56, 0.64, 1) 300ms both',
            }}
          />

          {/* STAGE 1: Bouncing Dot lands at checkmark start (0ms -> 380ms) */}
          <circle
            cx="208"
            cy="206"
            r="17"
            fill={pal.tick}
            style={{
              transformOrigin: '208px 206px',
              animation: 'mctLogoDotBounce 390ms cubic-bezier(0.22, 1, 0.36, 1) 0ms both',
            }}
          />

          {/* STAGE 4: Individual Letters enter with distinct transitions (960ms + stagger) */}
          {pal.letters.map((ch, idx) => {
            const xPos = pal.letterXs[idx];
            const animName = LETTER_ANIMS[idx % LETTER_ANIMS.length];
            const delayMs = 950 + idx * 68;
            const initialColor = onLightSurface ? pal.lightInitialText : '#ffffff';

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
                        ? 'mctLogoLetterToWhite 320ms ease-out 1380ms forwards'
                        : undefined,
                    } as React.CSSProperties
                  }
                >
                  {ch}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
