import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Share } from 'lucide-react';
import type { PortalKind } from '../lib/api';
import {
  detectStandaloneMode,
  hasCompletedLegacyScopeMigration,
  isPortalMarkedInstalled,
  markLegacyScopeMigrationDone,
  markPortalInstalled,
  PORTAL_SUBPATH,
} from '../lib/pwa';
import { AnimatedMctLogo } from './AnimatedMctLogo';
import { PORTAL_WAVE_THEMES } from './MorphingWaveHeader';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface MandatoryInstallGateProps {
  portal: PortalKind;
  children: React.ReactNode;
}

function detectIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

function detectInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /WhatsApp|FBAN|FBAV|Instagram|Line|Telegram/i.test(navigator.userAgent);
}

export const MandatoryInstallGate: React.FC<MandatoryInstallGateProps> = ({
  portal,
  children,
}) => {
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandaloneMode());
  const [portalInstalled, setPortalInstalled] = useState<boolean>(() =>
    isPortalMarkedInstalled(portal)
  );
  const [verifyingExistingInstall, setVerifyingExistingInstall] = useState<boolean>(() =>
    !detectStandaloneMode() && isPortalMarkedInstalled(portal)
  );
  const [launchedAfterInstall, setLaunchedAfterInstall] = useState<boolean>(false);
  const [openingApp, setOpeningApp] = useState<boolean>(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<'ios' | 'inapp' | 'menu' | null>(null);

  const deferredRef = useRef<BeforeInstallPromptEvent | null>(null);
  const isIOS = detectIOS();
  const isInApp = detectInAppBrowser();
  const theme = PORTAL_WAVE_THEMES[portal];

  // Record this specific portal as installed whenever launched in standalone mode
  useEffect(() => {
    if (isStandalone) {
      markPortalInstalled(portal, true);
      setPortalInstalled(true);
    }
  }, [isStandalone, portal]);

  const completeInstallAndOpen = useCallback(() => {
    setDeferredPrompt(null);
    deferredRef.current = null;
    markPortalInstalled(portal, true);
    setPortalInstalled(true);
    setOpeningApp(true);

    window.setTimeout(() => {
      try {
        if (!detectStandaloneMode()) {
          window.open(window.location.href, '_self');
        }
      } catch {
        // Ignore navigation blocks
      }
      setLaunchedAfterInstall(true);
      setOpeningApp(false);
    }, 950);
  }, [portal]);

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setIsStandalone(detectStandaloneMode());
    mq.addEventListener?.('change', onDisplayChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      deferredRef.current = promptEvt;
      setDeferredPrompt(promptEvt);
      setFallbackNotice(null);
      markLegacyScopeMigrationDone();

      // Browser fired beforeinstallprompt for THIS portal's manifest -> this specific portal is NOT installed yet
      markPortalInstalled(portal, false);
      setPortalInstalled(false);
      setVerifyingExistingInstall(false);

      const ua = (navigator as Navigator & { userActivation?: { isActive?: boolean } })
        .userActivation;
      if (ua?.isActive) {
        promptEvt
          .prompt()
          .then(() => promptEvt.userChoice)
          .then((choice) => {
            if (choice.outcome === 'accepted') {
              completeInstallAndOpen();
            }
          })
          .catch(() => {});
      }
    };

    const onAppInstalled = () => {
      completeInstallAndOpen();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    // Smart check:
    // 1) If THIS portal was previously installed on this device and beforeinstallprompt doesn't fire within 450ms,
    //    unlock immediately so we never ask them to install this same portal twice.
    // 2) If on MCT CR or MCT AD, THIS portal is NOT installed, and an old pre-v4 root MCT AS scope is blocking
    //    beforeinstallprompt, perform a 1-time silent scope-shrink hop so MCT CR / MCT AD can install independently.
    const checkTimer = window.setTimeout(() => {
      setVerifyingExistingInstall(false);

      if (
        !detectStandaloneMode() &&
        !deferredRef.current &&
        !isPortalMarkedInstalled(portal) &&
        (portal === 'cr' || portal === 'super_admin') &&
        !isIOS &&
        !isInApp &&
        !hasCompletedLegacyScopeMigration()
      ) {
        markLegacyScopeMigrationDone();
        const sub = PORTAL_SUBPATH[portal];
        window.location.replace(`../?return_to=${sub}`);
      }
    }, 650);

    return () => {
      window.clearTimeout(checkTimer);
      mq.removeEventListener?.('change', onDisplayChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [completeInstallAndOpen, isIOS, isInApp, portal]);

  // Unlock straight into the portal if:
  // - Running inside its standalone app window, OR
  // - Just finished installing, OR
  // - THIS specific portal is already installed on this device (and browser confirmed by not firing beforeinstallprompt)
  if (
    isStandalone ||
    launchedAfterInstall ||
    (portalInstalled && !verifyingExistingInstall && !deferredPrompt)
  ) {
    return <>{children}</>;
  }

  if (verifyingExistingInstall) {
    return <div className="min-h-[100dvh] w-full bg-[#030712]" />;
  }

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      let promptEvt = deferredRef.current || deferredPrompt;

      if (!promptEvt && !isIOS && !isInApp) {
        await new Promise((r) => window.setTimeout(r, 400));
        promptEvt = deferredRef.current;
      }

      if (promptEvt) {
        await promptEvt.prompt();
        const choice = await promptEvt.userChoice;
        if (choice.outcome === 'accepted') {
          completeInstallAndOpen();
        }
        return;
      }

      if (isInApp) {
        setFallbackNotice('inapp');
      } else if (isIOS) {
        setFallbackNotice('ios');
      } else {
        setFallbackNotice('menu');
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Install ${theme.code}`}
      className="min-h-[100dvh] w-full bg-[#030712] flex items-center justify-center p-5 select-none"
      style={{
        backgroundColor: '#030712',
        backgroundImage: `radial-gradient(circle at 50% 45%, ${theme.splashAura} 0%, rgba(3, 7, 18, 0) 65%)`,
      }}
    >
      {/* Single Centered Dimmed-Dark Install Pop-Up Card */}
      <div className="w-full max-w-xs sm:max-w-sm rounded-3xl bg-slate-900/95 text-white p-7 shadow-2xl border border-white/10 text-center space-y-6 animate-step-forward">
        {openingApp ? (
          <div className="py-5 space-y-3">
            <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-400" />
            <h3 className="text-lg font-extrabold text-white">Opening {theme.code}...</h3>
          </div>
        ) : (
          <>
            <div className="space-y-3.5">
              <div className="flex justify-center">
                <AnimatedMctLogo portal={portal} className="w-24 h-24" onLightSurface={false} />
              </div>
              <div>
                <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-slate-300 mb-1.5">
                  MCT
                </span>
                <h1 className="text-xl font-extrabold tracking-tight text-white">
                  Install {theme.code}
                </h1>
                <p className="text-xs text-slate-400 mt-1">{theme.name}</p>
              </div>
            </div>

            {fallbackNotice === 'inapp' && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 flex items-center justify-center gap-2">
                <ExternalLink className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Open this link in Chrome or Safari to install {theme.code}.</span>
              </div>
            )}

            {fallbackNotice === 'ios' && (
              <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-300">
                Tap <Share className="w-3.5 h-3.5 inline text-sky-400 mx-0.5" />{' '}
                <strong>Share</strong> → <strong>Add to Home Screen</strong> to install{' '}
                <strong>{theme.code}</strong>.
              </div>
            )}

            {fallbackNotice === 'menu' && (
              <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                Tap browser menu <strong>⋮ → Install app</strong> to add{' '}
                <strong>{theme.code}</strong> as its own app icon.
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleInstallClick()}
              disabled={installing}
              className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
            >
              <Download className="w-4 h-4" />
              {installing ? `Installing ${theme.code}...` : `Install ${theme.code}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
