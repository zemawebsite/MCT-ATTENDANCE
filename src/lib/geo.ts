/**
 * Geofencing & GPS utilities for ESUT Mechatronics Engineering (MCT)
 * Default reference: ESUT Agbani Campus (Enugu State, Nigeria)
 */

export const ESUT_DEFAULT_COORDS = {
  lat: 6.3106,
  lng: 7.5378,
  radius_m: 75,
  venue: 'ESUT MCT Lecture Hall, Agbani',
};

export interface GeoFix {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

/** Haversine distance in meters between two WGS84 coordinates */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000; // Earth radius in meters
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

/** Capture current GPS position with high-accuracy request */
export function captureCurrentPosition(timeoutMs = 12000): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('GPS / Geolocation is not supported on this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          timestamp: pos.timestamp,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Enable GPS to mark attendance.'));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('GPS signal unavailable. Move near a window or turn on High Accuracy.'));
        } else {
          reject(new Error('GPS timed out. Please retry in a few seconds.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 15000,
      }
    );
  });
}

/**
 * Evaluates whether a student's GPS fix is within the lecture geofence,
 * accounting for indoor concrete drift (allows up to +25m grace when accuracy is poor).
 */
export function evaluateGeofence(
  studentLat: number,
  studentLng: number,
  accuracyM: number,
  targetLat: number,
  targetLng: number,
  radiusM: number
): { withinFence: boolean; distanceM: number; effectiveRadiusM: number } {
  const distanceM = calculateDistanceMeters(studentLat, studentLng, targetLat, targetLng);
  const indoorGrace = Math.min(Math.max(accuracyM * 0.35, 0), 30);
  const effectiveRadiusM = Math.round(radiusM + indoorGrace);
  return {
    withinFence: distanceM <= effectiveRadiusM,
    distanceM,
    effectiveRadiusM,
  };
}
