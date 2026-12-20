import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Share,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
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
  const [justInstalled, setJustInstalled] = useState<boolean>(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  const isIOS = detectIOS();
  const isInApp = detectInAppBrowser();
  const theme = PORTAL_WAVE_THEMES[portal];

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setIsStandalone(detectStandalone());
    mq.addEventListener?.('change', onDisplayChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setJustInstalled(true);
      try {
        localStorage.setItem(`mct_installed_${portal}`, 'true');
      } catch {
        // Ignore storage quota errors
      }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      mq.removeEventListener?.('change', onDisplayChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [portal]);

  if (isStandalone) {
    return <>{children}</>;
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        setJustInstalled(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-white sm:bg-slate-950 flex flex-col sm:items-center sm:justify-center sm:p-6 lg:p-10 relative overflow-x-hidden">
      {/* Desktop/Tablet Ambient Glow */}
      <div
        className="hidden sm:block pointer-events-none fixed -top-32 -left-24 w-96 h-96 rounded-full blur-3xl opacity-25"
        style={{ background: theme.gradMid }}
      />
      <div
        className="hidden sm:block pointer-events-none fixed -bottom-32 -right-24 w-96 h-96 rounded-full blur-3xl opacity-20"
        style={{ background: theme.gradEnd }}
      />

      {/* Responsive Mobile Full-Sheet & Desktop 2-Column Split Card */}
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
                {theme.code} • Web App
              </span>
              <h2 className="text-2xl font-extrabold leading-snug">
                Install {theme.code} to Continue
              </h2>
              <p className="text-xs text-white/80 leading-relaxed">
                Every student and representative accesses {theme.code} directly from their
                installed home-screen or desktop app icon.
              </p>
            </div>

            <div className="space-y-2.5 text-xs pt-2">
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Dedicated standalone app icon for {theme.code}</span>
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

        {/* Interactive Wave Header + Clean White Install Sheet */}
        <div className="lg:col-span-7 flex-1 flex flex-col bg-white text-slate-900">
          <MorphingWaveHeader
            portal={portal}
            variant="install"
            headline={`Get the ${theme.code} App`}
            subheadline={`Install ${theme.code} on your phone or computer before signing in.`}
          />

          <div className="flex-1 px-6 sm:px-8 pt-3 pb-8 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              {/* App Identity Row */}
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                <img
                  src={theme.iconSrc}
                  alt={theme.code}
                  className="w-16 h-16 rounded-2xl shadow-md border border-slate-200 shrink-0"
                />
                <div className="text-left">
                  <span
                    className={`inline-block text-[10px] font-mono font-extrabold uppercase tracking-widest px-2.5 py-0.5 rounded-full border ${theme.accentSoftBg} ${theme.accentSoftBorder} ${theme.accentText}`}
                  >
                    Required App
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900 mt-1">
                    {theme.code} — {theme.name}
                  </h2>
                  <p className="text-xs text-slate-500">{theme.department}</p>
                </div>
              </div>

              {justInstalled ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-2 text-center animate-step-forward">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <h3 className="text-base font-extrabold text-slate-900">
                    {theme.code} Installed!
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Open the <strong>{theme.code}</strong> icon from your home screen or desktop
                    apps to sign in and continue.
                  </p>
                </div>
              ) : isInApp ? (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-left space-y-2 text-xs text-amber-900">
                  <div className="font-extrabold flex items-center gap-2 text-amber-700">
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    Open in Chrome or Safari First
                  </div>
                  <p className="leading-relaxed">
                    You opened this link inside an in-app browser (such as WhatsApp). Tap the{' '}
                    <strong>3 dots (⋮)</strong> or browser icon in the corner and choose{' '}
                    <strong>"Open in Chrome / Safari"</strong> to install{' '}
                    <strong>{theme.code}</strong>.
                  </p>
                </div>
              ) : deferredPrompt ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    disabled={installing}
                    className={`w-full py-4 rounded-full text-white font-bold text-sm tracking-wide transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer ${theme.pillBtn} ${theme.pillShadow}`}
                  >
                    <Download className="w-5 h-5" />
                    {installing ? `Installing ${theme.code}...` : `Install ${theme.code} App Now`}
                  </button>
                  <p className="text-[11px] text-center text-slate-400">
                    Fast 1-tap install • Works on Android, iOS, Windows & Mac.
                  </p>
                </div>
              ) : isIOS ? (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left space-y-3 text-xs text-slate-700">
                  <div className="font-extrabold text-slate-900 flex items-center gap-2">
                    <Smartphone className={`w-4 h-4 ${theme.accentText}`} />
                    Install on iPhone / iPad (Safari):
                  </div>
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>
                      Tap the <Share className="w-3.5 h-3.5 inline text-sky-600 mx-0.5" />{' '}
                      <strong>Share</strong> button in Safari.
                    </li>
                    <li>
                      Scroll down and tap <strong>"Add to Home Screen"</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong>, then launch <strong>{theme.code}</strong> from your
                      home screen.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left space-y-2.5 text-xs text-slate-600">
                  <div className="font-extrabold text-slate-900 flex items-center gap-2">
                    <Download className={`w-4 h-4 ${theme.accentText}`} />
                    Install or Launch {theme.code}
                  </div>
                  <p className="leading-relaxed">
                    Click the <strong>Install icon</strong> in your browser's address bar (or menu{' '}
                    <strong>⋮ → Install app / Add to Home screen</strong>) to add{' '}
                    <strong>{theme.code}</strong> to your device.
                  </p>
                  <p className={`text-[11px] font-semibold ${theme.accentText}`}>
                    Already installed? Click <strong>"Open in app"</strong> in the address bar or
                    open <strong>{theme.code}</strong> from your home screen / desktop.
                  </p>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
              <span>{theme.code} Official Web App</span>
              <span>Mobile & Desktop Ready</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
