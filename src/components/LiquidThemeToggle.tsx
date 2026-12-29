import React, { useEffect, useRef, useState } from 'react';

interface LiquidThemeToggleProps {
  theme: 'dark' | 'light';
  onToggle: (next: 'dark' | 'light') => void;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}

/**
 * Liquid Glass Solar-Eclipse Theme Toggle
 * Faithfully recreates the 3-beat choreography from the reference video:
 *   1. Ghost icon on destination side fades away; glass thumb lifts & stretches.
 *   2. At midpoint, the 8 sun rays retract -> golden eclipse corona ring glows
 *      (or in reverse, crescent moon expands back into the eclipse ring).
 *   3. Shadow disc carves into a luminous crescent moon (or rays burst into the sun),
 *      thumb docks softly with curved specular rim highlights, opposite ghost icon fades in.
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
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Keep synced if parent resets theme externally
  useEffect(() => {
    if (animState === 'idle') {
      setPhase(isDark ? 'dark' : 'light');
    }
  }, [isDark, animState]);

  const handleClick = () => {
    clearTimers();
    const next: 'dark' | 'light' = isDark ? 'light' : 'dark';
    const goingDark = next === 'dark';

    setAnimState(goingDark ? 'to-dark' : 'to-light');

    // Beat 2: Hit total solar-eclipse ring right at the center of the slide
    const tMid = window.setTimeout(() => {
      setPhase('eclipse');
      // Switch actual dashboard palette right as the eclipse crosses center
      onToggle(next);
    }, 220);

    // Beat 3: Carve eclipse ring into crescent moon (or burst into crisp sun)
    const tMorph = window.setTimeout(() => {
      setPhase(goingDark ? 'dark' : 'light');
    }, 430);

    // Settle back to idle cleanly after spring dock
    const tEnd = window.setTimeout(() => {
      setAnimState('idle');
    }, 780);

    timersRef.current.push(tMid, tMorph, tEnd);
  };

  // Compact header dimensions vs showcase dimensions
  const trackClass =
    size === 'md'
      ? 'w-[104px] h-[48px] p-[4px]'
      : 'w-[78px] h-[36px] p-[3px]';
  const iconSize = size === 'md' ? 20 : 15;
  const ghostSize = size === 'md' ? 18 : 13;

  const isTransit = animState !== 'idle';

  return (
    <button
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
      {/* Subtle inner ambient track reflection */}
      <span className="mct-liquid-toggle-sheen pointer-events-none absolute inset-0 rounded-full" />

      {/* Left Ghost Sun (only faintly visible when docked on Dark side) */}
      <span
        aria-hidden="true"
        className={`relative z-10 flex-1 flex items-center justify-center transition-all duration-300 ${
          isDark && !isTransit ? 'opacity-45 scale-100' : 'opacity-0 scale-75'
        }`}
      >
        <svg
          width={ghostSize}
          height={ghostSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          className="text-slate-200"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
        </svg>
      </span>

      {/* Right Ghost Moon (only faintly visible when docked on Light side) */}
      <span
        aria-hidden="true"
        className={`relative z-10 flex-1 flex items-center justify-center transition-all duration-300 ${
          !isDark && !isTransit ? 'opacity-50 scale-100' : 'opacity-0 scale-75'
        }`}
      >
        <svg
          width={ghostSize}
          height={ghostSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-[#4a4136]"
        >
          <path d="M20.2 14.4A8.2 8.2 0 1 1 9.6 3.8a6.4 6.4 0 0 0 10.6 10.6Z" />
        </svg>
      </span>

      {/* Sliding Liquid Glass Lens Thumb */}
      <span
        aria-hidden="true"
        className={`mct-liquid-toggle-thumb flex items-center justify-center rounded-full ${
          isDark ? 'is-dark' : 'is-light'
        } ${animState === 'to-dark' ? 'is-transit-dark' : ''} ${
          animState === 'to-light' ? 'is-transit-light' : ''
        }`}
      >
        {/* Inner optical lens rim specular highlights */}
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
            strokeWidth="2.1"
            style={{
              transformOrigin: '12px 12px',
              transform:
                phase === 'light'
                  ? 'scale(1) rotate(0deg)'
                  : phase === 'eclipse'
                  ? 'scale(0.62) rotate(18deg)'
                  : 'scale(0.25) rotate(35deg)',
              opacity: phase === 'light' ? 1 : 0,
              stroke: phase === 'eclipse' ? '#fcd34d' : '#1f1a14',
              transition:
                'transform 290ms cubic-bezier(0.34, 1.35, 0.64, 1), opacity 210ms ease, stroke 200ms ease',
            }}
          >
            <line x1="12" y1="2.2" x2="12" y2="4.9" />
            <line x1="12" y1="19.1" x2="12" y2="21.8" />
            <line x1="2.2" y1="12" x2="4.9" y2="12" />
            <line x1="19.1" y1="12" x2="21.8" y2="12" />
            <line x1="5.07" y1="5.07" x2="6.98" y2="6.98" />
            <line x1="17.02" y1="17.02" x2="18.93" y2="18.93" />
            <line x1="5.07" y1="18.93" x2="6.98" y2="17.02" />
            <line x1="17.02" y1="6.98" x2="18.93" y2="5.07" />
          </g>

          {/* Eclipse Ring / Core Disc */}
          <circle
            cx="12"
            cy="12"
            r={phase === 'light' ? 4.3 : phase === 'eclipse' ? 5.6 : 6.1}
            style={{
              fill:
                phase === 'light'
                  ? '#1a1510'
                  : phase === 'eclipse'
                  ? 'rgba(10, 9, 8, 0.92)'
                  : '#f8fafc',
              stroke:
                phase === 'eclipse'
                  ? '#fde68a'
                  : phase === 'dark'
                  ? 'rgba(255, 255, 255, 0.25)'
                  : 'transparent',
              strokeWidth: phase === 'eclipse' ? 1.65 : 0,
              filter:
                phase === 'eclipse'
                  ? 'drop-shadow(0 0 4px rgba(251, 191, 36, 0.85))'
                  : phase === 'dark'
                  ? 'drop-shadow(0 0 5px rgba(255, 255, 255, 0.35))'
                  : 'none',
              transition:
                'r 280ms cubic-bezier(0.34, 1.35, 0.64, 1), fill 240ms ease, stroke 220ms ease, filter 260ms ease',
            }}
          />

          {/* Carving Shadow Disc that shifts diagonally to carve the Eclipse Ring into a Crescent Moon */}
          <circle
            cx={phase === 'dark' ? 15.1 : 12}
            cy={phase === 'dark' ? 9.1 : 12}
            r={phase === 'dark' ? 5.3 : 0.1}
            style={{
              fill: '#141210',
              opacity: phase === 'dark' ? 1 : 0,
              transition:
                'cx 320ms cubic-bezier(0.22, 1, 0.36, 1), cy 320ms cubic-bezier(0.22, 1, 0.36, 1), r 260ms ease, opacity 180ms ease',
            }}
          />
        </svg>
      </span>
    </button>
  );
};
