import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { PortalKind } from '../lib/store';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallAppBannerProps {
  portal: PortalKind;
}

const APP_INFO = {
  student: {
    name: 'MCT AS',
    subtitle: 'Install Student Attendance App',
    icon: '/MCT-ATTENDANCE/icon-student-192.png',
    btnClass: 'bg-emerald-600 hover:bg-emerald-500',
    borderClass: 'border-emerald-500/30 bg-emerald-950/50',
  },
  cr: {
    name: 'MCT CR',
    subtitle: 'Install Course Rep Console App',
    icon: '/MCT-ATTENDANCE/icon-mct-cr-192.png',
    btnClass: 'bg-sky-600 hover:bg-sky-500',
    borderClass: 'border-sky-500/30 bg-sky-950/50',
  },
  super_admin: {
    name: 'MCT AD',
    subtitle: 'Install Super Admin Console App',
    icon: '/MCT-ATTENDANCE/icon-mct-ad-192.png',
    btnClass: 'bg-amber-600 hover:bg-amber-500',
    borderClass: 'border-amber-500/30 bg-amber-950/50',
  },
} as const;

export const InstallAppBanner: React.FC<InstallAppBannerProps> = ({ portal }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const installedHandler = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  if (isStandalone || dismissed || !deferredPrompt) return null;

  const info = APP_INFO[portal];

  const handleInstall = async () => {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  return (
    <div className={`border-b px-4 py-2.5 ${info.borderClass}`}>
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={info.icon}
            alt={info.name}
            className="w-9 h-9 rounded-lg border border-white/10 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{info.name}</div>
            <div className="text-[11px] text-slate-300 truncate">{info.subtitle}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleInstall}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-semibold transition ${info.btnClass}`}
          >
            <Download className="w-3.5 h-3.5" />
            Install {info.name}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss install prompt"
            className="p-1 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
