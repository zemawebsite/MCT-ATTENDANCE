import { useCallback, useEffect, useState } from 'react';
import type { PortalKind } from './api';

export type ThemeMode = 'dark' | 'light';

export interface ToggleOrigin {
  x: number;
  y: number;
}

const THEME_META_COLOR: Record<PortalKind, Record<ThemeMode, string>> = {
  student: { dark: '#064e3b', light: '#eef6f3' },
  cr: { dark: '#0c4a6e', light: '#eef4f9' },
  super_admin: { dark: '#78350f', light: '#f4efe6' },
};

function storageKey(portal: PortalKind): string {
  return `mct_theme_mode_${portal}`;
}

export function readStoredTheme(portal: PortalKind): ThemeMode {
  try {
    const val = localStorage.getItem(storageKey(portal));
    if (val === 'light' || val === 'dark') return val;
    if (portal === 'super_admin') {
      const legacy = localStorage.getItem('mct_ad_theme_mode');
      if (legacy === 'light' || legacy === 'dark') return legacy;
    }
  } catch {
    // Ignore storage quota errors
  }
  return 'dark';
}

export function applyThemeToDocument(portal: PortalKind, mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.portal = portal;
  document.documentElement.dataset.theme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_META_COLOR[portal][mode]);
  }
  try {
    localStorage.setItem(storageKey(portal), mode);
  } catch {
    // Ignore storage quota errors
  }
}

type DocWithViewTransition = Document & {
  startViewTransition?: (cb: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

/**
 * Triggers a smooth radial circular eclipse wave radiating from the toggle's exact
 * screen coordinates using the native View Transition API, falling back gracefully
 * to our synchronized 520ms CSS custom-property crossfade on older browsers.
 */
export function usePortalTheme(portal: PortalKind) {
  const [theme, setTheme] = useState<ThemeMode>(() => readStoredTheme(portal));

  useEffect(() => {
    applyThemeToDocument(portal, theme);
  }, [portal, theme]);

  const changeTheme = useCallback(
    (next: ThemeMode, origin?: ToggleOrigin) => {
      if (typeof document === 'undefined') {
        setTheme(next);
        return;
      }

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const doc = document as DocWithViewTransition;

      if (!doc.startViewTransition || prefersReduced) {
        applyThemeToDocument(portal, next);
        setTheme(next);
        return;
      }

      const x = origin?.x ?? window.innerWidth - 48;
      const y = origin?.y ?? 32;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      document.documentElement.classList.add('mct-eclipse-transitioning');

      const transition = doc.startViewTransition(() => {
        applyThemeToDocument(portal, next);
        setTheme(next);
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 620,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // Graceful fallback
        });

      transition.finished.finally(() => {
        document.documentElement.classList.remove('mct-eclipse-transitioning');
      });
    },
    [portal]
  );

  return { theme, changeTheme };
}
