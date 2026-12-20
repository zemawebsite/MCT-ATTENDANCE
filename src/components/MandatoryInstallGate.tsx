import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Share, ShieldCheck, WifiOff } from 'lucide-react';
import type { PortalKind } from '../lib/api';
import { MorphingWaveHeader, PORTAL_WAVE_THEMES } from './MorphingWaveHeader';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface MandatoryInstallGateProps {
  portal: PortalKind;
  children: React.ReactNode;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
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
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandalone());
  const [launchedAfterInstall, setLaunchedAfterInstall] = useState<boolean>(false);
  const [openingApp, setOpeningApp] = useState<boolean>(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<'ios' | 'inapp' | 'already' | null>(null);

  const deferredRef = useRef<BeforeInstallPromptEvent | null>(null);
  const isIOS = detectIOS();
  const isInApp = detectInAppBrowser();
  const theme = PORTAL_WAVE_THEMES[portal];

  const completeInstallAndOpen = useCallback(() => {
    setDeferredPrompt(null);
    deferredRef.current = null;
    setOpeningApp(true);
    try {
      localStorage.setItem(`mct_installed_${portal}`, 'true');
    } catch {
      // Ignore storage quota errors
    }

    // Attempt to hand off to the newly registered standalone PWA scope and auto-open smoothly
    window.setTimeout(() => {
      try {
        if (!detectStandalone()) {
          window.open(window.location.href, '_self');
        }
      } catch {
        // Ignore popup/navigation blocks
      }
      setLaunchedAfterInstall(true);
      setOpeningApp(false);
    }, 1200);
  }, [portal]);

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setIsStandalone(detectStandalone());
    mq.addEventListener?.('change', onDisplayChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      deferredRef.current = promptEvt;
      setDeferredPrompt(promptEvt);
      setFallbackNotice(null);

      // Automatically trigger the native install prompt immediately whenever browser activation allows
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
    return () => {
      mq.removeEventListener?.('change', onDisplayChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [completeInstallAndOpen]);

  if (isStandalone || launchedAfterInstall) {
    return <>{children}</>;
  }

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      let promptEvt = deferredRef.current || deferredPrompt;

      // Wait briefly in case beforeinstallprompt is still completing registration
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
        setFallbackNotice('already');
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-white sm:bg-slate-950 flex flex-col sm:items-center sm:justify-center sm:p-6 lg:p-10 relative overflow-x-hidden">
      {/* Ambient Backdrop Glow */}
      <div
        className="hidden sm:block pointer-events-none fixed -top-32 -left-24 w-96 h-96 rounded-full blur-3xl opacity-25"
        style={{ background: theme.gradMid }}
      />
      <div
        className="hidden sm:block pointer-events-none fixed -bottom-32 -right-24 w-96 h-96 rounded-full blur-3xl opacity-20"
        style={{ background: theme.gradEnd }}
      />

      {/* Responsive Background Landing Shell */}
      <div className="relative z-10 w-full flex-1 sm:flex-initial sm:max-w-[470px] lg:max-w-[920px] bg-white sm:rounded-[32px] sm:shadow-2xl sm:overflow-hidden lg:grid lg:grid-cols-12 flex flex-col">
        {/* Desktop Left Showcase Panel */}
        <aside
          className={`hidden lg:flex lg:col-span-5 relative flex-col justify-between p-9 text-white overflow-hidden bg-gradient-to-br ${theme.desktopPanelBg}`}
        >
          <div className="pointer-events-none absolute -top-16 -right-16 w-56 h-56 rounded-full bg-white/10 blur-2xl" />
          <div className="relative z-10 space-y-6">
            <img
              src={theme.iconSrc}
              alt={theme.code}
              className="w-20 h-20 rounded-[22px] shadow-2xl border-2 border-white/25"
            />
            <div className="space-y-2">
              <span className="inline-block text-[11px] font-mono font-bold uppercase tracking-widest px-3 py-0.5 rounded-full bg-white/15 border border-white/20">
                {theme.code}
              </span>
              <h2 className="text-2xl font-extrabold leading-snug">{theme.name}</h2>
              <p className="text-xs text-white/80 leading-relaxed">{theme.department}</p>
            </div>

            <div className="space-y-2.5 text-xs pt-2">
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>MCT</span>
              </div>
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>Offline lecture-hall caching & instant launch</span>
              </div>
            </div>
          </div>

          <div className="relative z-10 text-[11px] text-white/70 font-medium">
            {theme.department}
          </div>
        </aside>

        {/* Clean Wave Header + Minimal White Sheet (No written-out manual instructions) */}
        <div className="lg:col-span-7 flex-1 flex flex-col bg-white text-slate-900 min-h-[420px]">
          <MorphingWaveHeader
            portal={portal}
            variant="install"
            headline={theme.code}
            subheadline={theme.department}
          />
          <div className="flex-1 px-6 sm:px-8 py-8 flex items-center justify-center" />
        </div>
      </div>

      {/* AUTOMATIC INSTALL POP-UP MODAL */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Install ${theme.code}`}
        className="fixed inset-0 z-40 flex items-center justify-center p-5 bg-slate-950/60 backdrop-blur-xs"
      >
        <div className="w-full max-w-xs sm:max-w-sm rounded-3xl bg-white text-slate-900 p-6 sm:p-7 shadow-2xl border border-slate-100 text-center space-y-5 animate-badge-bloom">
          {openingApp ? (
            <div className="py-4 space-y-3">
              <CheckCircle2 className={`w-12 h-12 mx-auto ${theme.accentText}`} />
              <h3 className="text-lg font-extrabold text-slate-900">Opening {theme.code}...</h3>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <img
                  src={theme.iconSrc}
                  alt={theme.code}
                  className="w-20 h-20 rounded-[22px] mx-auto shadow-xl border border-slate-200/80"
                />
                <div>
                  <h3 className="text-xl font-extrabold tracking-tight text-slate-900">
                    Install {theme.code}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">{theme.name}</p>
                </div>
              </div>

              {fallbackNotice === 'inapp' && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-center justify-center gap-2">
                  <ExternalLink className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>Open this link in Chrome or Safari to install.</span>
                </div>
              )}

              {fallbackNotice === 'ios' && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                  Tap <Share className="w-3.5 h-3.5 inline text-sky-600 mx-0.5" />{' '}
                  <strong>Share</strong> → <strong>Add to Home Screen</strong>.
                </div>
              )}

              {fallbackNotice === 'already' && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                  <strong>{theme.code}</strong> is already installed — tap{' '}
                  <strong>Open in app</strong> at the top bar or open it from your home screen.
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleInstallClick()}
                disabled={installing}
                className={`w-full py-3.5 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
              >
                <Download className="w-4 h-4" />
                {installing ? 'Installing...' : 'Install'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
