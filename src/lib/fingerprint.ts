/**
 * Multi-layered Browser & Hardware Fingerprinting
 * Combines Canvas rendering signature, WebGL GPU renderer, screen geometry,
 * CPU/memory/platform metadata, and timezone into a deterministic SHA-256 hash.
 * Works consistently across normal & private/incognito sessions on the same device.
 */

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a 64-bit-like hash for non-HTTPS local testing
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 240, 60);
    ctx.fillStyle = '#10b981';
    ctx.fillText('MCT-ESUT-FP-v1', 8, 12);
    ctx.strokeStyle = '#38bdf8';
    ctx.arc(190, 30, 18, 0, Math.PI * 1.6);
    ctx.stroke();
    return canvas.toDataURL();
  } catch {
    return 'canvas-err';
  }
}

function getWebGLSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl') ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) return String(gl.getParameter(gl.RENDERER) || 'webgl');
    const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
    const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    return `${vendor}::${renderer}`;
  } catch {
    return 'webgl-err';
  }
}

export function getDeviceLabel(): string {
  const ua = navigator.userAgent || 'Unknown Device';
  if (/iPhone/i.test(ua)) return 'iPhone (iOS)';
  if (/iPad/i.test(ua)) return 'iPad (iPadOS)';
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android\s[\d.]+;\s([^)]+)\)/i);
    return match ? `Android — ${match[1].split('Build')[0].trim()}` : 'Android Phone';
  }
  if (/Windows/i.test(ua)) return 'Windows Browser';
  if (/Macintosh/i.test(ua)) return 'Mac Browser';
  if (/Linux/i.test(ua)) return 'Linux Browser';
  return 'Web Device';
}

export interface DeviceFingerprintResult {
  hash: string;
  shortId: string;
  label: string;
}

let cachedFingerprint: DeviceFingerprintResult | null = null;

export async function getDeviceFingerprint(): Promise<DeviceFingerprintResult> {
  if (cachedFingerprint) return cachedFingerprint;

  const nav = navigator as Navigator & { deviceMemory?: number };
  const signals = [
    navigator.platform || '',
    navigator.language || '',
    String(navigator.hardwareConcurrency || ''),
    String(nav.deviceMemory || ''),
    String(navigator.maxTouchPoints || ''),
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    String(window.devicePixelRatio || 1),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    getWebGLSignature(),
    getCanvasSignature(),
  ].join('|');

  const hash = await sha256Hex(signals);
  cachedFingerprint = {
    hash,
    shortId: `DEV-${hash.slice(0, 8).toUpperCase()}`,
    label: getDeviceLabel(),
  };
  return cachedFingerprint;
}

export function normalizeRegNo(raw: string): string {
  return raw.replace(/[\s/\\-]+/g, '').toUpperCase().trim();
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function generateSessionPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
