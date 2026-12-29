/**
 * Zero-dependency Web Audio API System Sound & Notification Engine
 * Provides default system notification chimes for MCT CR and MCT AD dashboards.
 */

const SOUND_PREF_KEY = 'mct_staff_sound_enabled';
const NOTIFY_SETUP_KEY = 'mct_staff_notify_setup_done';
const STUDENT_NOTIFY_KEY = 'mct_student_notify_setup_done';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // Ignore
  }
}

export function isNotificationsSetupDone(): boolean {
  try {
    return localStorage.getItem(NOTIFY_SETUP_KEY) === 'true';
  } catch {
    return false;
  }
}

export async function enableSoundAndNotifications(): Promise<boolean> {
  setSoundEnabled(true);
  getAudioContext();
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore browser permission dialog errors
      }
    }
  }
  try {
    localStorage.setItem(NOTIFY_SETUP_KEY, 'true');
  } catch {
    // Ignore
  }
  playSystemSound('notify');
  return true;
}

function dispatchOsNotification(title: string, body: string, iconFile: string): void {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return;
  }
  const icon = `${import.meta.env.BASE_URL}${iconFile}`;
  try {
    new Notification(title, { body, icon });
  } catch {
    // Android standalone PWAs require ServiceWorkerRegistration.showNotification
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, { body, icon }))
        .catch(() => {});
    }
  }
}

export function isStudentNotificationsSetupDone(): boolean {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      return true;
    }
    return localStorage.getItem(STUDENT_NOTIFY_KEY) === 'true';
  } catch {
    return false;
  }
}

export async function enableStudentNotifications(): Promise<boolean> {
  getAudioContext();
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore permission dialog issues
      }
    }
  }
  try {
    localStorage.setItem(STUDENT_NOTIFY_KEY, 'true');
  } catch {
    // Ignore
  }
  playSystemSound('notify');
  return true;
}

export function sendStudentNotification(
  title: string,
  body: string,
  sound: SystemSoundType = 'notify'
): void {
  playSystemSound(sound);
  dispatchOsNotification(title, body, 'icon-student-192.png?v=4');
}

export function sendLiveNotification(
  title: string,
  body: string,
  sound: SystemSoundType = 'notify'
): void {
  playSystemSound(sound);
  const iconFile = title.includes('MCT AD')
    ? 'icon-mct-ad-192.png?v=4'
    : 'icon-mct-cr-192.png?v=4';
  dispatchOsNotification(title, body, iconFile);
}

function playTone(
  freq: number,
  durationSec: number,
  startOffsetSec = 0,
  type: OscillatorType = 'sine',
  peakGain = 0.14
): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export type SystemSoundType = 'success' | 'toggle_on' | 'toggle_off' | 'alert' | 'notify';

export function playSystemSound(kind: SystemSoundType): void {
  switch (kind) {
    case 'toggle_on':
      playTone(587.33, 0.14, 0, 'sine', 0.13);
      playTone(880.0, 0.22, 0.09, 'sine', 0.15);
      break;
    case 'toggle_off':
      playTone(659.25, 0.14, 0, 'sine', 0.12);
      playTone(440.0, 0.2, 0.09, 'sine', 0.11);
      break;
    case 'success':
      playTone(523.25, 0.12, 0, 'triangle', 0.12);
      playTone(783.99, 0.18, 0.08, 'triangle', 0.13);
      break;
    case 'alert':
      playTone(330.0, 0.14, 0, 'triangle', 0.13);
      playTone(261.63, 0.22, 0.11, 'triangle', 0.13);
      break;
    case 'notify':
      playTone(740.0, 0.12, 0, 'sine', 0.12);
      playTone(987.77, 0.2, 0.08, 'sine', 0.14);
      break;
  }
}
