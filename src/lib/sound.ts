/**
 * Zero-dependency Web Audio API System Sound Engine
 * Provides crisp, subtle system chimes for MCT CR and MCT AD dashboards.
 */

const SOUND_PREF_KEY = 'mct_staff_sound_enabled';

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
    return val === null ? true : val === 'true'; // Enabled by default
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

function playTone(
  freq: number,
  durationSec: number,
  startOffsetSec = 0,
  type: OscillatorType = 'sine',
  peakGain = 0.12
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
      // Crisp ascending two-note chime
      playTone(587.33, 0.14, 0, 'sine', 0.12); // D5
      playTone(880.0, 0.22, 0.09, 'sine', 0.14); // A5
      break;
    case 'toggle_off':
      // Soft descending two-note chime
      playTone(659.25, 0.14, 0, 'sine', 0.11); // E5
      playTone(440.0, 0.2, 0.09, 'sine', 0.1); // A4
      break;
    case 'success':
      // Clean confirmation double-chime
      playTone(523.25, 0.12, 0, 'triangle', 0.11); // C5
      playTone(783.99, 0.18, 0.08, 'triangle', 0.12); // G5
      break;
    case 'alert':
      // Subtle low double-pulse warning
      playTone(330.0, 0.14, 0, 'triangle', 0.12); // E4
      playTone(261.63, 0.22, 0.11, 'triangle', 0.12); // C4
      break;
    case 'notify':
      // Gentle notification ping for new check-ins / requests
      playTone(740.0, 0.11, 0, 'sine', 0.1); // F#5
      playTone(987.77, 0.18, 0.08, 'sine', 0.11); // B5
      break;
  }
}
