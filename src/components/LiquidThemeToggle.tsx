import React, { useEffect, useRef, useState } from 'react';
import type { ThemeMode, ToggleOrigin } from '../lib/theme';

interface LiquidThemeToggleProps {
  theme: ThemeMode;
  onToggle: (next: ThemeMode, origin?: ToggleOrigin) => void;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}

/**
 * Enhanced Liquid Glass Solar-Eclipse Theme Toggle:
 *   1. Ghost icon on destination side dissolves; glass lens thumb lifts with elastic stretch.
 *   2. At midpoint, 8 sun rays retract into a glowing corona ring -> a luminous corona burst
 *      ripples off the toggle while a circular View Transition wave sweeps the entire portal.
 *   3. Shadow disc sweeps diagonally to carve a crisp crescent moon (or bursts into the sun),
 *      lens docks with spring damping and curved specular rim highlights.
 */
export const LiquidThemeToggle: React.FC<LiquidThemeToggleProps> = ({
  theme,
  onToggle,
  size = 'sm',
  ariaLabel,
}) => {
  const isDark = theme === 'dark';
  const [animState, setAnimState] = useState<'idle' | 'to-dark' | 'to-light'>('idle');
  const [phase, setPhase] = useState<'light' | 'eclipse' | 'dark'>(isDark ? 'dark' : 'light');
  const [burstKey, setBurstKey] = useState(0);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (animState === 'idle') {
      setPhase(isDark ? 'dark' : 'light');
    }
  }, [isDark, animState]);

  const handleClick = () => {
    clearTimers();
    const next: ThemeMode = isDark ? 'light' : 'dark';
    const goingDark = next === 'dark';

    const rect = btnRef.current?.getBoundingClientRect();
    const origin: ToggleOrigin | undefined = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : undefined;

    setAnimState(goingDark ? 'to-dark' : 'to-light');

    // Beat 2: Total solar eclipse ring right at center -> unleash circular wave across screen
    const tMid = window.setTimeout(() => {
      setPhase('eclipse');
      setBurstKey((k) => k + 1);
      onToggle(next, origin);
    }, 200);

    // Beat 3: Carve eclipse ring into crescent moon (or burst rays into crisp sun)
    const tMorph = window.setTimeout(() => {
      setPhase(goingDark ? 'dark' : 'light');
    }, 440);

    // Spring settle back to idle
    const tEnd = window.setTimeout(() => {
      setAnimState('idle');
    }, 760);

    timersRef.current.push(tMid, tMorph, tEnd);
  };

  const trackClass =
    size === 'md'
      ? 'w-[96px] h-[44px] p-[4px]'
      : 'w-[70px] h-[34px] p-[3px]';
  const iconSize = size === 'md' ? 19 : 14;
  const ghostSize = size === 'md' ? 17 : 12.5;
  const isTransit = animState !== 'idle';

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={ariaLabel || (isDark ? 'Switch to light mode' : 'Switch to dark mode')}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      onClick={handleClick}
      data-mode={theme}
      data-anim={animState}
      data-phase={phase}
      className={`mct-liquid-toggle relative inline-flex items-center rounded-full shrink-0 select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mct-primary)] ${trackClass}`}
    >
      {/* Corona Wave Burst Halo (radiates out of button right at eclipse midpoint) */}
      {burstKey > 0 && (
        <span
          key={burstKey}
          aria-hidden="true"
          className="mct-eclipse-burst pointer-events-none absolute inset-0 rounded-full"
        />
      )}

      {/* Subtle curved glass sheen overlay */}
      <span className="mct-liquid-toggle-sheen pointer-events-none absolute inset-0 rounded-full" />

      {/* Left Ghost Sun (visible when docked on Dark side) */}
      <span
        aria-hidden="true"
        className={`relative z-10 flex-1 flex items-center justify-center transition-all duration-300 ${
          isDark && !isTransit ? 'opacity-50 scale-100' : 'opacity-0 scale-50'
        }`}
      >
        <svg
          width={ghostSize}
          height={ghostSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          className="text-slate-200"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
        </svg>
      </span>

      {/* Right Ghost Moon (visible when docked on Light side) */}
      <span
        aria-hidden="true"
        className={`relative z-10 flex-1 flex items-center justify-center transition-all duration-300 ${
          !isDark && !isTransit ? 'opacity-55 scale-100' : 'opacity-0 scale-50'
        }`}
      >
        <svg
          width={ghostSize}
          height={ghostSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ color: 'var(--mct-primary-text)' }}
        >
          <path d="M20.2 14.4A8.2 8.2 0 1 1 9.6 3.8a6.4 6.4 0 0 0 10.6 10.6Z" />
        </svg>
      </span>

      {/* Sliding Liquid Glass Optical Lens Thumb */}
      <span
        aria-hidden="true"
        className={`mct-liquid-toggle-thumb flex items-center justify-center rounded-full ${
          isDark ? 'is-dark' : 'is-light'
        } ${animState === 'to-dark' ? 'is-transit-dark' : ''} ${
          animState === 'to-light' ? 'is-transit-light' : ''
        }`}
      >
        <span className="mct-liquid-thumb-glint pointer-events-none absolute inset-0 rounded-full" />

        {/* Solar-Eclipse Morphing Icon SVG */}
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 24 24"
          className="relative z-10 overflow-visible"
        >
          {/* 8 Sun Rays: retract inward & vanish during eclipse / dark */}
          <g
            strokeLinecap="round"
            strokeWidth="2.2"
            style={{
              transformOrigin: '12px 12px',
              transform:
                phase === 'light'
                  ? 'scale(1) rotate(0deg)'
                  : phase === 'eclipse'
                  ? 'scale(0.58) rotate(22deg)'
                  : 'scale(0.2) rotate(42deg)',
              opacity: phase === 'light' ? 1 : 0,
              stroke: phase === 'eclipse' ? 'var(--mct-primary-text)' : '#1c1814',
              transition:
                'transform 300ms cubic-bezier(0.34, 1.38, 0.64, 1), opacity 210ms ease, stroke 200ms ease',
            }}
          >
            <line x1="12" y1="2.1" x2="12" y2="4.9" />
            <line x1="12" y1="19.1" x2="12" y2="21.9" />
            <line x1="2.1" y1="12" x2="4.9" y2="12" />
            <line x1="19.1" y1="12" x2="21.9" y2="12" />
            <line x1="5.0" y1="5.0" x2="6.95" y2="6.95" />
            <line x1="17.05" y1="17.05" x2="19.0" y2="19.0" />
            <line x1="5.0" y1="19.0" x2="6.95" y2="17.05" />
            <line x1="17.05" y1="6.95" x2="19.0" y2="5.0" />
          </g>

          {/* Eclipse Corona Ring / Core Disc */}
          <circle
            cx="12"
            cy="12"
            r={phase === 'light' ? 4.35 : phase === 'eclipse' ? 5.8 : 6.15}
            style={{
              fill:
                phase === 'light'
                  ? '#1c1814'
                  : phase === 'eclipse'
                  ? 'rgba(8, 10, 14, 0.92)'
                  : '#ffffff',
              stroke:
                phase === 'eclipse'
                  ? 'var(--mct-primary-text)'
                  : phase === 'dark'
                  ? 'rgba(255, 255, 255, 0.25)'
                  : 'transparent',
              strokeWidth: phase === 'eclipse' ? 1.8 : 0,
              filter:
                phase === 'eclipse'
                  ? 'drop-shadow(0 0 6px var(--mct-primary-text))'
                  : phase === 'dark'
                  ? 'drop-shadow(0 0 5px rgba(255, 255, 255, 0.4))'
                  : 'none',
              transition:
                'r 290ms cubic-bezier(0.34, 1.38, 0.64, 1), fill 230ms ease, stroke 200ms ease, filter 260ms ease',
            }}
          />

          {/* Carving Shadow Disc creating the Crescent Moon */}
          <circle
            cx={phase === 'dark' ? 15.2 : 12}
            cy={phase === 'dark' ? 9.0 : 12}
            r={phase === 'dark' ? 5.4 : 0.1}
            style={{
              fill: '#101218',
              opacity: phase === 'dark' ? 1 : 0,
              transition:
                'cx 320ms cubic-bezier(0.22, 1, 0.36, 1), cy 320ms cubic-bezier(0.22, 1, 0.36, 1), r 260ms ease, opacity 170ms ease',
            }}
          />
        </svg>
      </span>
    </button>
  );
};
