import React, { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface LiquidCapsuleItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

interface LiquidCapsuleNavProps<T extends string> {
  items: ReadonlyArray<LiquidCapsuleItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
}

/**
 * Floating Liquid-Glass Capsule Navigation Bar (inspired by the reference video):
 * - Hovers above the bottom edge with curved frosted obsidian glass & specular rim highlights.
 * - A single optical liquid-glass button pill physically glides between tabs, elastically
 *   stretching mid-transit with a glowing portal-primary rim glint before settling smoothly.
 */
export function LiquidCapsuleNav<T extends string>({
  items,
  activeId,
  onSelect,
}: LiquidCapsuleNavProps<T>) {
  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.id === activeId)
  );
  const count = items.length;
  const [stretching, setStretching] = useState<'none' | 'left' | 'right'>('none');
  const prevIdxRef = useRef(activeIndex);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevIdxRef.current;
    if (prev !== activeIndex) {
      setStretching(activeIndex > prev ? 'right' : 'left');
      prevIdxRef.current = activeIndex;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setStretching('none'), 380);
    }
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [activeIndex]);

  const pillWidthPct = 100 / count;

  return (
    <div
      className="fixed inset-x-0 z-30 flex justify-center px-3 pointer-events-none"
      style={{ bottom: 'max(14px, env(safe-area-inset-bottom, 14px))' }}
    >
      <nav
        aria-label="Student Portal Navigation"
        className="mct-liquid-capsule pointer-events-auto relative w-full max-w-[430px] rounded-full p-[5px] select-none"
      >
        {/* Subtle curved glass sheen overlay */}
        <span className="mct-liquid-capsule-sheen pointer-events-none absolute inset-0 rounded-full" />

        <div
          className="relative grid"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {/* Shared Sliding Liquid-Glass Active Pill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 flex items-center"
            style={{
              width: `${pillWidthPct}%`,
              transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
              transition: 'transform 460ms cubic-bezier(0.32, 1.28, 0.45, 1)',
            }}
          >
            <div
              className={`mct-liquid-pill w-full h-full rounded-full ${
                stretching === 'right'
                  ? 'is-stretch-right'
                  : stretching === 'left'
                  ? 'is-stretch-left'
                  : ''
              }`}
            >
              <span className="mct-liquid-thumb-glint pointer-events-none absolute inset-0 rounded-full" />
            </div>
          </div>

          {/* Interactive Icon Tabs */}
          {items.map(({ id, label, icon: Icon, badge }) => {
            const isActive = id === activeId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative z-10 py-2.5 px-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold tracking-tight transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'mct-text-primary scale-[1.03]'
                    : 'text-slate-400/90 hover:text-slate-200 active:scale-95'
                }`}
              >
                <span className="relative flex items-center justify-center">
                  <Icon
                    className={`w-[19px] h-[19px] transition-transform duration-300 ${
                      isActive ? 'stroke-[2.3] -translate-y-[0.5px]' : 'stroke-[1.9]'
                    }`}
                  />
                  {badge && badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full mct-badge-solid text-[9.5px] font-extrabold flex items-center justify-center shadow">
                      {badge}
                    </span>
                  ) : null}
                </span>
                <span className="leading-none truncate max-w-full">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
