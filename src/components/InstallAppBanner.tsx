import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { PortalKind } from '../lib/api';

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
    icon: `${import.meta.env.BASE_URL}icon-student-192.png?v=4`,
  },
  cr: {
    name: 'MCT CR',
    subtitle: 'Install Course Rep Console App',
    icon: `${import.meta.env.BASE_URL}icon-mct-cr-192.png?v=4`,
  },
  super_admin: {
    name: 'MCT AD',
    subtitle: 'Install Super Admin Console App',
    icon: `${import.meta.env.BASE_URL}icon-mct-ad-192.png?v=4`,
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
    <div className="border-b mct-border-primary mct-bg-primary-soft px-4 py-2.5">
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg mct-btn-primary text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Install {info.name}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss install prompt"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
