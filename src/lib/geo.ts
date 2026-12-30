/**
 * Precision Geofencing & 3-Stage Smart GPS Lock Engine
 * for Mechatronics Engineering (MCT)
 */

export const MCT_DEFAULT_COORDS = {
  lat: 6.3106,
  lng: 7.5378,
  radius_m: 75,
  venue: 'MCT Lecture Hall',
};

// Kept as alias for any existing references
export const ESUT_DEFAULT_COORDS = MCT_DEFAULT_COORDS;

export const GEOFENCE_MIN_RADIUS_M = 5;
export const GEOFENCE_MAX_RADIUS_M = 100000; // 100 km max
export const GEOFENCE_PRESETS_M = [10, 20, 30, 40, 50, 75, 100] as const;
export const GEOFENCE_PRESETS_KM = [1, 2, 5, 10, 25, 50, 100] as const;
export const MAX_INDOOR_GRACE_M = 30;
export const INDOOR_GRACE_FACTOR = 0.45;

export type GpsQuality = 'satellite' | 'good' | 'fair' | 'coarse';

export interface GeoFix {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
  sampleCount: number;
  quality: GpsQuality;
  isLikelyDesktopIp: boolean;
}

export interface GeofenceEvaluation {
  withinFence: boolean;
  distanceM: number;
  radiusM: number;
  indoorGraceM: number;
  effectiveRadiusM: number;
  accuracyM: number;
  quality: GpsQuality;
  ratio: number; // 0 = dead center, 1 = right on edge, >1 = outside
  diagnostic: string;
}

export interface PrecisionCaptureOptions {
  /** Maximum total sampling window in ms (default 15000 for indoor Android cold-starts) */
  maxWaitMs?: number;
  /** Stop early once accuracy reaches this threshold (meters) */
  targetAccuracyM?: number;
  /** Minimum fresh samples to collect before early stop */
  minSamples?: number;
  /** AbortSignal to cancel watchPosition immediately when modal closes */
  signal?: AbortSignal;
  /** Live stream callback for radar / progress UI */
  onProgress?: (bestSoFar: GeoFix, elapsedMs: number) => void;
}

export function classifyGpsQuality(accuracyM: number): GpsQuality {
  if (!Number.isFinite(accuracyM) || accuracyM <= 0) return 'coarse';
  if (accuracyM <= 18) return 'satellite';
  if (accuracyM <= 45) return 'good';
  if (accuracyM <= 110) return 'fair';
  return 'coarse';
}

export function gpsQualityLabel(quality: GpsQuality): string {
  switch (quality) {
    case 'satellite':
      return 'High-Precision Satellite';
    case 'good':
      return 'Good Mobile GPS';
    case 'fair':
      return 'Fair / Indoor Drift';
    case 'coarse':
      return 'Coarse Network / Desktop IP';
  }
}

export function clampRadiusMeters(value: unknown, fallback = 75): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(GEOFENCE_MIN_RADIUS_M, Math.min(GEOFENCE_MAX_RADIUS_M, Math.round(num)));
}

export function computeIndoorGraceMeters(accuracyM: number, radiusM = 75): number {
  if (!Number.isFinite(accuracyM) || accuracyM <= 0) return 0;
  const safeR = clampRadiusMeters(radiusM, 75);
  if (safeR <= 50) {
    // Tight rooms (10m–50m): keep drift buffer proportional so 10m doesn't balloon into 50m!
    return Math.round(Math.min(accuracyM * 0.3, Math.max(8, Math.round(safeR * 0.45))));
  }
  return Math.round(Math.min(accuracyM * INDOOR_GRACE_FACTOR, MAX_INDOOR_GRACE_M));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  const rounded = Math.max(0, Math.round(meters));
  if (rounded < 1000) return `${rounded}m`;
  const km = rounded / 1000;
  return `${km >= 10 ? km.toFixed(1).replace(/\.0$/, '') : km.toFixed(2).replace(/\.?0+$/, '')}km`;
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

/**
 * Parses either raw coordinates ("6.3106, 7.5378") or a Google Maps URL
 * containing @lat,lng or q=lat,lng or ll=lat,lng.
 */
export function parseCoordsInput(input: string): { lat: number; lng: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const patterns = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|ll|destination)=(-?\d{1,2}\.\d+)(?:%2C|,)\s*(-?\d{1,3}\.\d+)/i,
    /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/,
  ];

  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180 &&
        !(lat === 0 && lng === 0)
      ) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }
  }
  return null;
}

/** Haversine distance in meters between two WGS84 coordinates */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/** Detects non-touch desktop/laptop devices that typically lack hardware GPS chips. */
export function isLikelyDesktopDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const hasCoarsePointer =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(pointer: coarse)').matches;
  return !isMobileUa && !hasCoarsePointer;
}

interface RawSample {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

function aggregateBestSamples(samples: RawSample[]): GeoFix {
  const sorted = [...samples].sort((a, b) => a.accuracy - b.accuracy);
  const sharpest = sorted[0];

  const accuracyCutoff = Math.max(sharpest.accuracy * 2.5, 45);
  const candidates = sorted.filter((s) => s.accuracy <= accuracyCutoff).slice(0, 4);

  const coherent = candidates.filter((s) => {
    if (s === sharpest) return true;
    const dist = calculateDistanceMeters(s.lat, s.lng, sharpest.lat, sharpest.lng);
    return dist <= Math.max(s.accuracy + sharpest.accuracy, 120);
  });

  const used = coherent.length > 0 ? coherent : [sharpest];
  let sumW = 0;
  let sumLat = 0;
  let sumLng = 0;
  for (const s of used) {
    const safeAcc = Math.max(s.accuracy, 3);
    const w = 1 / (safeAcc * safeAcc);
    sumW += w;
    sumLat += s.lat * w;
    sumLng += s.lng * w;
  }

  const lat = Number((sumLat / sumW).toFixed(6));
  const lng = Number((sumLng / sumW).toFixed(6));
  const effectiveAcc =
    used.length >= 2
      ? Math.max(3, Math.round(sharpest.accuracy * 0.92))
      : Math.max(1, Math.round(sharpest.accuracy));
  const quality = classifyGpsQuality(effectiveAcc);

  return {
    lat,
    lng,
    accuracy: effectiveAcc,
    timestamp: sorted[0].timestamp,
    sampleCount: samples.length,
    quality,
    isLikelyDesktopIp: isLikelyDesktopDevice() || effectiveAcc > 180,
  };
}

function mapGeoError(err: GeolocationPositionError | null): Error {
  if (!err) {
    return new Error(
      'Location signal timed out. Check that your phone Location toggle is ON, allow Location permission for this browser, and step near a window before retrying.'
    );
  }
  if (err.code === err.PERMISSION_DENIED) {
    return new Error(
      'Location permission denied. Open browser site settings → allow Location (Precise) and tap Retry GPS.'
    );
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return new Error(
      'Device Location is turned OFF or unavailable. Pull down quick settings → turn ON Location, then tap Retry GPS.'
    );
  }
  return new Error(
    'GPS signal took too long indoors. Make sure Location is ON, step near a window/door, and tap Retry GPS.'
  );
}

/**
 * 3-Stage Smart GPS Lock Engine:
 * 1) Streams high-accuracy satellite fixes via watchPosition (accepting warm fixes up to 20s old so Android/Samsung never hangs indoors).
 * 2) If no high-accuracy fix arrives within 5s (or returns unavailable/timeout), automatically triggers a fused Wi-Fi/cell fallback (enableHighAccuracy: false) so users indoors get a real position instead of a dead error.
 * 3) Keeps sampling up to maxWaitMs (default 15s) to upgrade to a sharper satellite lock automatically whenever possible.
 */
export function capturePrecisionPosition(
  options: PrecisionCaptureOptions = {}
): Promise<GeoFix> {
  const {
    maxWaitMs = 15000,
    targetAccuracyM = 20,
    minSamples = 2,
    signal,
    onProgress,
  } = options;

  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('GPS / Geolocation is not supported on this browser.'));
      return;
    }

    const startedAt = Date.now();
    const samples: RawSample[] = [];
    let watchId: number | null = null;
    let fallbackTimerId: number | null = null;
    let finishTimerId: number | null = null;
    let fallbackFired = false;
    let settled = false;
    let lastError: GeolocationPositionError | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (fallbackTimerId !== null) {
        window.clearTimeout(fallbackTimerId);
        fallbackTimerId = null;
      }
      if (finishTimerId !== null) {
        window.clearTimeout(finishTimerId);
        finishTimerId = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const finishWithBest = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (samples.length === 0) {
        reject(mapGeoError(lastError));
        return;
      }
      resolve(aggregateBestSamples(samples));
    };

    const pushPosition = (pos: GeolocationPosition) => {
      if (settled) return;
      const { latitude, longitude, accuracy } = pos.coords;
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        (latitude === 0 && longitude === 0)
      ) {
        return;
      }

      samples.push({
        lat: latitude,
        lng: longitude,
        accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 150,
        timestamp: pos.timestamp || Date.now(),
      });

      const best = aggregateBestSamples(samples);
      onProgress?.(best, Date.now() - startedAt);

      // Early lock once we have solid satellite accuracy
      if (samples.length >= minSamples && best.accuracy <= targetAccuracyM) {
        finishWithBest();
      } else if (samples.length >= 4 && best.accuracy <= 40) {
        finishWithBest();
      } else if (best.accuracy <= 12) {
        finishWithBest();
      }
    };

    const triggerFusedFallback = () => {
      if (settled || fallbackFired || samples.length > 0) return;
      fallbackFired = true;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          pushPosition(pos);
          // Give satellite watch up to 2.5s more to refine if fallback was coarse
          if (!settled && samples.length > 0) {
            const best = aggregateBestSamples(samples);
            if (best.accuracy <= 45) {
              finishWithBest();
            } else {
              if (finishTimerId !== null) window.clearTimeout(finishTimerId);
              finishTimerId = window.setTimeout(finishWithBest, 2500);
            }
          }
        },
        (err) => {
          lastError = err;
          if (err.code === err.PERMISSION_DENIED) {
            if (settled) return;
            settled = true;
            cleanup();
            reject(mapGeoError(err));
          }
        },
        {
          enableHighAccuracy: false,
          maximumAge: 180000,
          timeout: 8000,
        }
      );
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('GPS capture cancelled', 'AbortError'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    // Overall deadline
    finishTimerId = window.setTimeout(finishWithBest, maxWaitMs);

    // Stage 2 safety net: after 4.5s with zero satellite samples (common on Samsung indoors),
    // also ask Android Fused Location (Wi-Fi + Cell + warm GPS) while keeping satellite watch alive.
    fallbackTimerId = window.setTimeout(triggerFusedFallback, 4500);

    // Stage 1: Primary High-Accuracy Watch (accept warm fix up to 20s old so indoor cold-starts succeed)
    watchId = navigator.geolocation.watchPosition(
      pushPosition,
      (err) => {
        lastError = err;
        if (err.code === err.PERMISSION_DENIED) {
          if (settled) return;
          settled = true;
          cleanup();
          reject(mapGeoError(err));
          return;
        }
        // Trigger fused Wi-Fi/cell fallback immediately on unavailable/timeout
        triggerFusedFallback();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 20000,
        timeout: Math.max(8000, maxWaitMs - 1000),
      }
    );
  });
}

/** Backwards-compatible wrapper used across the app. */
export function captureCurrentPosition(timeoutMs = 15000): Promise<GeoFix> {
  return capturePrecisionPosition({ maxWaitMs: timeoutMs });
}

/**
 * Evaluates whether a student's GPS fix is within the lecture geofence,
 * using true set radius plus calibrated indoor concrete drift allowance.
 */
export function evaluateGeofence(
  studentLat: number,
  studentLng: number,
  accuracyM: number,
  targetLat: number,
  targetLng: number,
  radiusM: number
): GeofenceEvaluation {
  const safeRadius = clampRadiusMeters(radiusM, 75);
  const safeAccuracy = Number.isFinite(accuracyM) && accuracyM > 0 ? Math.round(accuracyM) : 0;
  const distanceM = calculateDistanceMeters(studentLat, studentLng, targetLat, targetLng);
  const indoorGraceM = computeIndoorGraceMeters(safeAccuracy, safeRadius);
  const effectiveRadiusM = safeRadius + indoorGraceM;
  const withinFence = distanceM <= effectiveRadiusM;
  const quality = classifyGpsQuality(safeAccuracy);
  const ratio = effectiveRadiusM > 0 ? distanceM / effectiveRadiusM : 99;

  let diagnostic = '';
  if (withinFence) {
    diagnostic = `Inside venue range (${formatDistance(distanceM)} from pin • ${formatDistance(
      effectiveRadiusM
    )} allowed).`;
  } else if (distanceM >= 1500) {
    if (safeAccuracy > 180) {
      diagnostic = `Your device returned a coarse network location (±${formatDistance(
        safeAccuracy
      )}), placing you ${formatDistance(
        distanceM
      )} away. Turn on phone High-Accuracy GPS or step near a window and tap Retry GPS.`;
    } else {
      diagnostic = `Your phone GPS (±${safeAccuracy}m) is ${formatDistance(
        distanceM
      )} from the saved lecture pin. If you are inside the hall, the pin may have been captured from a laptop/PC — ask your Course Rep to tap Edit → Lock My GPS on a phone.`;
    }
  } else if (safeAccuracy > 90 && distanceM <= effectiveRadiusM + safeAccuracy) {
    diagnostic = `Almost there! You are ${formatDistance(distanceM)} away, but indoor GPS accuracy is ±${safeAccuracy}m. Step closer to a door or window and tap Retry GPS.`;
  } else {
    diagnostic = `You are ${formatDistance(distanceM)} away (allowed: ${formatDistance(
      effectiveRadiusM
    )} including +${indoorGraceM}m indoor drift). Move closer to the lecture hall or ask your Course Rep to adjust the radius.`;
  }

  return {
    withinFence,
    distanceM,
    radiusM: safeRadius,
    indoorGraceM,
    effectiveRadiusM,
    accuracyM: safeAccuracy,
    quality,
    ratio,
    diagnostic,
  };
}
