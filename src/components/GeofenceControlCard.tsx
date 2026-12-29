import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
  Radio,
} from 'lucide-react';
import {
  buildGoogleMapsUrl,
  capturePrecisionPosition,
  clampRadiusMeters,
  formatDistance,
  GEOFENCE_MAX_RADIUS_M,
  GEOFENCE_MIN_RADIUS_M,
  GEOFENCE_PRESETS_M,
  gpsQualityLabel,
  isLikelyDesktopDevice,
  parseCoordsInput,
  type GeoFix,
} from '../lib/geo';

interface GeofenceControlCardProps {
  gpsLat: string;
  gpsLng: string;
  radiusM: string;
  onChangeLat: (v: string) => void;
  onChangeLng: (v: string) => void;
  onChangeRadius: (v: string) => void;
  onCaptureFeedback?: (msg: string, isWarning?: boolean) => void;
  compact?: boolean;
}

function describeRadiusScale(radius: number): string {
  if (radius <= 40) return 'Tight room / small lab';
  if (radius <= 85) return 'Standard lecture hall';
  if (radius <= 140) return 'Large hall / twin rooms';
  if (radius <= 280) return 'Building block / courtyard';
  if (radius <= 600) return 'Faculty complex';
  return 'Wide campus testing zone';
}

export const GeofenceControlCard: React.FC<GeofenceControlCardProps> = ({
  gpsLat,
  gpsLng,
  radiusM,
  onChangeLat,
  onChangeLng,
  onChangeRadius,
  onCaptureFeedback,
  compact = false,
}) => {
  const [locking, setLocking] = useState(false);
  const [liveFix, setLiveFix] = useState<GeoFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [pasteValue, setPasteValue] = useState('');
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const parsedLat = parseFloat(gpsLat);
  const parsedLng = parseFloat(gpsLng);
  const hasValidCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180 &&
    !(parsedLat === 0 && parsedLng === 0);

  const numericRadius = clampRadiusMeters(radiusM, 75);
  const sliderValue = Math.min(500, Math.max(20, numericRadius));
  const isDesktop = isLikelyDesktopDevice();

  const handleLockGps = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLocking(true);
    setGpsError(null);
    setPasteNote(null);

    try {
      const fix = await capturePrecisionPosition({
        maxWaitMs: 9500,
        targetAccuracyM: 18,
        minSamples: 2,
        signal: ctrl.signal,
        onProgress: (best) => {
          setLiveFix(best);
          onChangeLat(best.lat.toFixed(6));
          onChangeLng(best.lng.toFixed(6));
        },
      });
      setLiveFix(fix);
      onChangeLat(fix.lat.toFixed(6));
      onChangeLng(fix.lng.toFixed(6));
      const isCoarse = fix.quality === 'coarse' || fix.accuracy > 150;
      const msg = isCoarse
        ? `Warning: Coarse location (±${formatDistance(fix.accuracy)}). If on a laptop/PC, verify on Map or lock from a phone inside the hall.`
        : `Locked hall GPS (±${fix.accuracy}m • ${fix.sampleCount} samples): ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`;
      onCaptureFeedback?.(msg, isCoarse);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Unable to lock GPS.';
      setGpsError(msg);
      onCaptureFeedback?.(msg, true);
    } finally {
      setLocking(false);
    }
  };

  const handlePasteChange = (raw: string) => {
    setPasteValue(raw);
    if (!raw.trim()) {
      setPasteNote(null);
      return;
    }
    const parsed = parseCoordsInput(raw);
    if (parsed) {
      onChangeLat(parsed.lat.toFixed(6));
      onChangeLng(parsed.lng.toFixed(6));
      setLiveFix(null);
      setGpsError(null);
      setPasteNote(`Applied pin: ${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)}`);
      onCaptureFeedback?.(`Pin updated from pasted coordinates (${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)})`);
    } else {
      setPasteNote('Paste "6.3106, 7.5378" or a Google Maps link with @lat,lng');
    }
  };

  // Visual ring scale: inner solid circle = set radius, outer dashed ring = max indoor drift (+40m)
  const driftRatio = Math.min(0.45, Math.max(0.08, 40 / Math.max(numericRadius, 40)));
  const outerR = 34;
  const innerR = Math.max(16, Math.round(outerR * (1 - driftRatio * 0.45)));

  return (
    <div className={`rounded-2xl mct-inset ${compact ? 'p-3' : 'p-3.5'} space-y-3`}>
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 mct-text-primary shrink-0" />
          Precision Geofence &amp; Radius
        </span>

        <div className="flex items-center gap-2">
          {hasValidCoords && (
            <a
              href={buildGoogleMapsUrl(parsedLat, parsedLng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white transition"
              title="Verify exact saved pin on Google Maps"
            >
              <ExternalLink className="w-3 h-3" />
              Map
            </a>
          )}
          <button
            type="button"
            onClick={() => void handleLockGps()}
            disabled={locking}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg mct-btn-tinted text-[11px] font-semibold"
          >
            {locking ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                Locking...
              </>
            ) : (
              <>
                <Crosshair className="w-3 h-3" />
                Lock Hall GPS
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Multi-Sample Accuracy Readout */}
      {(locking || liveFix) && (
        <div
          className={`rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 border ${
            liveFix && (liveFix.quality === 'coarse' || liveFix.accuracy > 150)
              ? 'bg-rose-950/25 border-rose-500/35 text-rose-300'
              : 'mct-bg-primary-soft mct-border-primary mct-text-primary-soft'
          }`}
        >
          {locking ? (
            <Radio className="w-3.5 h-3.5 shrink-0 mt-0.5 animate-pulse mct-text-primary" />
          ) : liveFix && (liveFix.quality === 'coarse' || liveFix.accuracy > 150) ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 mct-text-primary" />
          )}
          <div className="min-w-0 leading-snug">
            {liveFix ? (
              <>
                <strong className="font-semibold">
                  {gpsQualityLabel(liveFix.quality)} (±{formatDistance(liveFix.accuracy)})
                </strong>{' '}
                <span>
                  • {liveFix.sampleCount} {liveFix.sampleCount === 1 ? 'sample' : 'samples'}
                  {locking ? ' — refining...' : ' locked'}
                </span>
                {(liveFix.quality === 'coarse' || liveFix.accuracy > 150) && (
                  <div className="mt-0.5 opacity-95">
                    Laptop/Wi-Fi IP locations can be <strong>10–66 km off</strong>. Lock GPS from a
                    phone inside the hall or paste the exact Google Maps pin below.
                  </div>
                )}
              </>
            ) : (
              <span>Sampling high-accuracy GPS satellites... hold steady for a few seconds.</span>
            )}
          </div>
        </div>
      )}

      {/* Proactive Desktop Hint (before locking) */}
      {!liveFix && !locking && isDesktop && (
        <div className="rounded-xl px-2.5 py-2 text-[10.5px] mct-surface text-slate-400 flex items-start gap-2 leading-snug">
          <AlertTriangle className="w-3.5 h-3.5 mct-text-primary shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-200">On a PC/laptop?</strong> Browser geolocation uses Wi-Fi/ISP
            and can be kilometres away. Prefer locking GPS from a <strong>phone at the hall</strong>{' '}
            or pasting a Google Maps link below.
          </span>
        </div>
      )}

      {gpsError && (
        <div className="rounded-xl px-3 py-2 mct-badge-danger text-[11px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Raw Lat / Lng Inputs */}
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <label className="block text-[10px] text-slate-400 mb-1">Latitude</label>
          <input
            value={gpsLat}
            onChange={(e) => {
              onChangeLat(e.target.value);
              setLiveFix(null);
            }}
            placeholder="6.310600"
            inputMode="decimal"
            className="w-full min-w-0 px-2.5 py-2 rounded-lg mct-input text-[11px] font-mono"
          />
        </div>
        <div className="min-w-0">
          <label className="block text-[10px] text-slate-400 mb-1">Longitude</label>
          <input
            value={gpsLng}
            onChange={(e) => {
              onChangeLng(e.target.value);
              setLiveFix(null);
            }}
            placeholder="7.537800"
            inputMode="decimal"
            className="w-full min-w-0 px-2.5 py-2 rounded-lg mct-input text-[11px] font-mono"
          />
        </div>
      </div>

      {/* Paste Google Maps Link / Coords */}
      <div className="space-y-1">
        <div className="relative">
          <Link2 className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={pasteValue}
            onChange={(e) => handlePasteChange(e.target.value)}
            placeholder='Paste Google Maps link or "lat, lng"'
            className="w-full min-w-0 pl-8 pr-2.5 py-1.5 rounded-lg mct-input text-[11px]"
          />
        </div>
        {pasteNote && (
          <p className="text-[10px] mct-text-primary px-0.5">{pasteNote}</p>
        )}
      </div>

      {/* Visual Coverage Radius Ring + Interactive Slider + Presets */}
      <div className="pt-2 border-t border-white/10 space-y-2.5">
        <div className="flex items-center gap-3">
          {/* Coverage Ring SVG */}
          <svg
            viewBox="0 0 80 80"
            className="w-16 h-16 shrink-0"
            aria-hidden="true"
          >
            <circle
              cx="40"
              cy="40"
              r={outerR}
              fill="none"
              stroke="var(--mct-primary-text)"
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <circle
              cx="40"
              cy="40"
              r={innerR}
              fill="var(--mct-primary-soft)"
              stroke="var(--mct-primary)"
              strokeWidth="2"
            />
            <circle cx="40" cy="40" r="4" fill="var(--mct-primary)" />
          </svg>

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-slate-200 truncate">
                Coverage Radius
              </label>
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="number"
                  min={GEOFENCE_MIN_RADIUS_M}
                  max={GEOFENCE_MAX_RADIUS_M}
                  value={radiusM}
                  onChange={(e) => onChangeRadius(e.target.value)}
                  className="w-20 px-2 py-1 rounded-lg mct-input text-xs font-mono text-right mct-text-primary font-bold"
                />
                <span className="text-[11px] text-slate-400">m</span>
              </div>
            </div>

            <input
              type="range"
              min={20}
              max={500}
              step={5}
              value={sliderValue}
              onChange={(e) => onChangeRadius(String(e.target.value))}
              className="w-full h-1.5 rounded-lg cursor-pointer"
              style={{ accentColor: 'var(--mct-primary)' }}
            />

            <div className="text-[10px] text-slate-400 leading-tight">
              <strong className="text-slate-200">{describeRadiusScale(numericRadius)}</strong> •{' '}
              auto concrete drift buffer (up to +40m on weak indoor GPS)
            </div>
          </div>
        </div>

        {/* One-Tap Presets */}
        <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5">
          {GEOFENCE_PRESETS_M.map((preset) => {
            const active = numericRadius === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeRadius(String(preset))}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                  active ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-300'
                }`}
              >
                {preset}m
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
