import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Share, Smartphone } from 'lucide-react';
import type { PortalKind } from '../lib/api';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface MandatoryInstallGateProps {
  portal: PortalKind;
  children: React.ReactNode;
}

const PORTAL_INSTALL_META = {
  student: {
    code: 'MCT AS',
    title: 'Install MCT AS App',
    subtitle: 'Mechatronics Engineering (MCT) Student Attendance',
    icon: '/icon-student-192.png',
    btnClass: 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/60',
    badgeClass: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
  },
  cr: {
    code: 'MCT CR',
    title: 'Install MCT CR App',
    subtitle: 'Course Representative Management Console',
    icon: '/icon-mct-cr-192.png',
    btnClass: 'bg-sky-600 hover:bg-sky-500 shadow-sky-950/60',
    badgeClass: 'text-sky-300 border-sky-500/30 bg-sky-500/10',
  },
  super_admin: {
    code: 'MCT AD',
    title: 'Install MCT AD App',
    subtitle: 'Super Admin Governance Console',
    icon: '/icon-mct-ad-192.png',
    btnClass: 'bg-amber-600 hover:bg-amber-500 shadow-amber-950/60',
    badgeClass: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
  },
} as const;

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
  const meta = PORTAL_INSTALL_META[portal];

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
        // Ignore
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

  // Already running as the installed standalone app -> unlock immediately!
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-7 shadow-2xl space-y-6 text-center">
        {/* App Icon */}
        <div className="flex flex-col items-center space-y-3">
          <img
            src={meta.icon}
            alt={meta.code}
            className="w-24 h-24 rounded-[22px] shadow-2xl border border-white/10"
          />
          <span
            className={`inline-block text-[11px] font-mono font-bold uppercase tracking-widest px-3 py-1 rounded-full border ${meta.badgeClass}`}
          >
            {meta.code} • Required App
          </span>
          <h1 className="text-2xl font-bold text-white tracking-tight">{meta.title}</h1>
          <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
            {meta.subtitle}. You must install the <strong>{meta.code}</strong> app onto your
            device before you can sign up or access the portal.
          </p>
        </div>

        {/* Installed Confirmation State */}
        {justInstalled ? (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-5 space-y-2 text-center">
            <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
            <h2 className="text-sm font-bold text-white">{meta.code} Installed!</h2>
            <p className="text-xs text-emerald-200 leading-relaxed">
              Close this browser tab and open the <strong>{meta.code}</strong> icon from your
              phone's home screen to continue.
            </p>
          </div>
        ) : isInApp ? (
          /* Opened inside WhatsApp / Instagram / Telegram in-app browser */
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-left space-y-2 text-xs text-amber-200">
            <div className="font-bold flex items-center gap-2 text-amber-300">
              <ExternalLink className="w-4 h-4 shrink-0" />
              Open in Chrome or Safari First
            </div>
            <p className="leading-relaxed">
              You opened this link inside an in-app browser (like WhatsApp). Tap the{' '}
              <strong>3 dots (⋮)</strong> or <strong>Safari / Browser icon</strong> in the corner
              and choose <strong>"Open in Chrome / Safari"</strong> so you can install{' '}
              <strong>{meta.code}</strong>.
            </p>
          </div>
        ) : deferredPrompt ? (
          /* Native 1-tap Install Prompt Available (Android Chrome / Desktop Chrome / Edge) */
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleInstallClick}
              disabled={installing}
              className={`w-full py-3.5 rounded-2xl text-white font-bold text-sm shadow-lg transition flex items-center justify-center gap-2 ${meta.btnClass}`}
            >
              <Download className="w-5 h-5" />
              {installing ? `Installing ${meta.code}...` : `Install ${meta.code} Now`}
            </button>
            <p className="text-[11px] text-slate-400">
              Lightweight (~500 KB) • Works offline in lecture halls • Opens directly from your
              home screen.
            </p>
          </div>
        ) : isIOS ? (
          /* iPhone / iPad Safari Guide */
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-left space-y-3 text-xs text-slate-300">
            <div className="font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              How to Install on iPhone / iPad (Safari):
            </div>
            <ol className="space-y-2 list-decimal list-inside text-slate-300 leading-relaxed">
              <li>
                Tap the <Share className="w-3.5 h-3.5 inline text-sky-400 mx-0.5" />{' '}
                <strong>Share</strong> button at the bottom of Safari.
              </li>
              <li>
                Scroll down and tap <strong>"Add to Home Screen"</strong>.
              </li>
              <li>
                Tap <strong>Add</strong>, then open the <strong>{meta.code}</strong> icon from your
                home screen.
              </li>
            </ol>
          </div>
        ) : (
          /* Fallback for Chrome/Edge when app is already installed or prompt hasn't fired yet */
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-left space-y-2.5 text-xs text-slate-300">
            <div className="font-bold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-400" />
              Install {meta.code} from Browser Menu
            </div>
            <p className="leading-relaxed text-slate-400">
              Tap your browser's <strong>Install icon</strong> in the address bar (or open the menu{' '}
              <strong>⋮ → Install app / Add to Home screen</strong>), then open{' '}
              <strong>{meta.code}</strong> from your installed app icon.
            </p>
            <p className="text-[11px] text-emerald-400">
              Already installed? Tap <strong>"Open in app"</strong> in the address bar or launch{' '}
              <strong>{meta.code}</strong> from your home screen.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
