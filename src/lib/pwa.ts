import type { PortalKind } from './api';

const INSTALLED_KEY_PREFIX = 'mct_pwa_installed_v4_';
const SCOPE_MIGRATION_KEY = 'mct_scope_migrated_v4';

export const PORTAL_SUBPATH: Record<PortalKind, string> = {
  student: 'mct-as',
  cr: 'mct-cr',
  super_admin: 'mct-ad',
};

export function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isPortalMarkedInstalled(portal: PortalKind): boolean {
  try {
    return localStorage.getItem(`${INSTALLED_KEY_PREFIX}${portal}`) === 'true';
  } catch {
    return false;
  }
}

export function markPortalInstalled(portal: PortalKind, installed: boolean): void {
  try {
    const key = `${INSTALLED_KEY_PREFIX}${portal}`;
    if (installed) {
      localStorage.setItem(key, 'true');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasCompletedLegacyScopeMigration(): boolean {
  try {
    return localStorage.getItem(SCOPE_MIGRATION_KEY) === 'done';
  } catch {
    return true;
  }
}

export function markLegacyScopeMigrationDone(): void {
  try {
    localStorage.setItem(SCOPE_MIGRATION_KEY, 'done');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Registers an isolated Service Worker strictly scoped to this portal's directory
 * (/MCT-ATTENDANCE/mct-as/, /MCT-ATTENDANCE/mct-cr/, or /MCT-ATTENDANCE/mct-ad/)
 * and cleans up any old root-wide (/MCT-ATTENDANCE/) registration so the 3 web apps
 * never interfere with each other's install prompts or app windows.
 */
export async function registerIsolatedPortalServiceWorker(portal: PortalKind): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const portalScope = `${normalizedBase}${PORTAL_SUBPATH[portal]}/`;
  const swUrl = `${normalizedBase}sw.js`;

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) {
      try {
        const scopePath = new URL(reg.scope).pathname;
        // Unregister old parent-level SW that spanned all 3 apps at once
        if (scopePath === normalizedBase) {
          await reg.unregister();
        }
      } catch {
        // Ignore URL parse errors
      }
    }

    const reg = await navigator.serviceWorker.register(swUrl, {
      scope: portalScope,
      updateViaCache: 'none',
    });

    // Check immediately for a newer deploy whenever the app opens or wakes up
    const checkForUpdate = () => {
      void reg.update().catch(() => {});
    };
    checkForUpdate();
    window.setInterval(checkForUpdate, 60000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
    window.addEventListener('online', checkForUpdate);
  } catch {
    // Ignore SW registration errors in private/restricted modes
  }
}
