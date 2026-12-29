import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  Link2,
  Loader2,
  Map as MapIcon,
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
  GEOFENCE_PRESETS_KM,
  GEOFENCE_PRESETS_M,
  gpsQualityLabel,
  isLikelyDesktopDevice,
  parseCoordsInput,
  type GeoFix,
} from '../lib/geo';
import { InteractiveMapPicker } from './InteractiveMapPicker';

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
  if (radius <= 750) return 'Faculty complex';
  if (radius <= 2500) return 'Campus-wide zone';
  if (radius <= 15000) return 'Town / district testing zone';
  return 'Regional wide-area zone';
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
  const initialMeters = clampRadiusMeters(radiusM, 75);
  const [unit, setUnit] = useState<'m' | 'km'>(() => (initialMeters >= 1000 ? 'km' : 'm'));
  const [showMap, setShowMap] = useState(true);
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

  const numericRadiusM = clampRadiusMeters(radiusM, 75);
  const displayUnitValue =
    unit === 'km'
      ? Number((numericRadiusM / 1000).toFixed(2))
      : numericRadiusM;
  const isDesktop = isLikelyDesktopDevice();

  const handleUnitChange = (next: 'm' | 'km') => {
    setUnit(next);
    if (next === 'km' && numericRadiusM < 500) {
      onChangeRadius('1000');
    } else if (next === 'm' && numericRadiusM >= 1000) {
      onChangeRadius('100');
    }
  };

  const handleUnitInputChange = (raw: string) => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val)) {
      onChangeRadius(raw);
      return;
    }
    const meters = unit === 'km' ? Math.round(val * 1000) : Math.round(val);
    onChangeRadius(String(Math.max(GEOFENCE_MIN_RADIUS_M, Math.min(GEOFENCE_MAX_RADIUS_M, meters))));
  };

  const handleLockGps = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLocking(true);
    setGpsError(null);
    setPasteNote(null);

    try {
      const fix = await capturePrecisionPosition({
        maxWaitMs: 15000,
        targetAccuracyM: 20,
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
      if (isCoarse) setShowMap(true);
      const msg = isCoarse
        ? `PC/Network gave ±${formatDistance(fix.accuracy)} accuracy. Drag the map pin to your exact building — or tap Lock My GPS from a phone!`
        : `Locked exact GPS spot (±${fix.accuracy}m • ${fix.sampleCount} samples): ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`;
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
      setShowMap(true);
      setPasteNote(`Pin moved to: ${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)}`);
      onCaptureFeedback?.(`Pin updated (${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)})`);
    } else {
      setPasteNote('Paste "6.3106, 7.5378" or a Google Maps link with @lat,lng');
    }
  };

  const handleMapCoordsChange = (nextLat: number, nextLng: number) => {
    onChangeLat(nextLat.toFixed(6));
    onChangeLng(nextLng.toFixed(6));
    setLiveFix(null);
    setGpsError(null);
    setPasteNote(`Pinned exact spot on map: ${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}`);
  };

  return (
    <div className={`rounded-2xl mct-inset ${compact ? 'p-3' : 'p-3.5'} space-y-3`}>
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 mct-text-primary shrink-0" />
          Exact Location Pin &amp; Spread
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg mct-btn-ghost text-[10.5px] font-semibold"
          >
            <MapIcon className="w-3 h-3" />
            {showMap ? 'Hide' : 'Map'}
            {showMap ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {hasValidCoords && (
            <a
              href={buildGoogleMapsUrl(parsedLat, parsedLng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg mct-btn-ghost text-[10.5px] font-medium"
              title="Open pin in Google Maps"
            >
              <ExternalLink className="w-3 h-3" />
              GMap
            </a>
          )}

          <button
            type="button"
            onClick={() => void handleLockGps()}
            disabled={locking}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg mct-btn-primary text-[11px] font-semibold"
          >
            {locking ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                Locking...
              </>
            ) : (
              <>
                <Crosshair className="w-3 h-3" />
                Lock My GPS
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
                  {locking ? ' — refining...' : ' updated'}
                </span>
                {(liveFix.quality === 'coarse' || liveFix.accuracy > 150) && (
                  <div className="mt-0.5 opacity-95">
                    This PC/network has no GPS chip, so the browser guessed loosely.{' '}
                    <strong>Search &amp; drag the pin below to your exact building</strong> — or tap{' '}
                    <strong>Lock My GPS</strong> on a phone!
                  </div>
                )}
              </>
            ) : (
              <span>Sampling high-accuracy GPS satellites... hold steady for a few seconds.</span>
            )}
          </div>
        </div>
      )}

      {/* Proactive Desktop Hint */}
      {!liveFix && !locking && isDesktop && (
        <div className="rounded-xl px-2.5 py-2 text-[10.5px] mct-surface text-slate-400 flex items-start gap-2 leading-snug">
          <AlertTriangle className="w-3.5 h-3.5 mct-text-primary shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-200">On a PC/laptop?</strong> Search your location or{' '}
            <strong>drag the pin directly onto your exact spot</strong> on the map below (phones
            with GPS chips lock automatically).
          </span>
        </div>
      )}

      {gpsError && (
        <div className="rounded-xl px-3 py-2 mct-badge-danger text-[11px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Live Interactive Drag-to-Pin Map */}
      {showMap && hasValidCoords && (
        <InteractiveMapPicker
          lat={parsedLat}
          lng={parsedLng}
          radiusM={numericRadiusM}
          onChangeCoords={handleMapCoordsChange}
        />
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

      {/* Radius Spread Controls — Meters OR Kilometers (up to 100 km!) */}
      <div className="pt-2 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-slate-200">
              Spread Distance
            </label>
            <div className="inline-flex rounded-lg p-0.5 mct-surface">
              <button
                type="button"
                onClick={() => handleUnitChange('m')}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  unit === 'm' ? 'mct-btn-primary' : 'text-slate-400 hover:text-white cursor-pointer'
                }`}
              >
                m
              </button>
              <button
                type="button"
                onClick={() => handleUnitChange('km')}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  unit === 'km' ? 'mct-btn-primary' : 'text-slate-400 hover:text-white cursor-pointer'
                }`}
              >
                km
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <input
              type="number"
              min={unit === 'km' ? 0.1 : GEOFENCE_MIN_RADIUS_M}
              max={unit === 'km' ? 100 : GEOFENCE_MAX_RADIUS_M}
              step={unit === 'km' ? 0.5 : 5}
              value={displayUnitValue}
              onChange={(e) => handleUnitInputChange(e.target.value)}
              className="w-20 px-2 py-1 rounded-lg mct-input text-xs font-mono text-right mct-text-primary font-bold"
            />
            <span className="text-[11px] font-semibold text-slate-400">{unit}</span>
          </div>
        </div>

        <input
          type="range"
          min={unit === 'km' ? 0.5 : 20}
          max={unit === 'km' ? 100 : 1000}
          step={unit === 'km' ? 0.5 : 10}
          value={
            unit === 'km'
              ? Math.min(100, Math.max(0.5, numericRadiusM / 1000))
              : Math.min(1000, Math.max(20, numericRadiusM))
          }
          onChange={(e) => handleUnitInputChange(e.target.value)}
          className="w-full h-1.5 rounded-lg cursor-pointer"
          style={{ accentColor: 'var(--mct-primary)' }}
        />

        <div className="text-[10px] text-slate-400 leading-tight flex items-center justify-between gap-2 flex-wrap">
          <span>
            <strong className="text-slate-200">{describeRadiusScale(numericRadiusM)}</strong> •
            exact circle shown on map
          </span>
          <span className="font-mono mct-text-primary font-semibold">
            {formatDistance(numericRadiusM)} radius
          </span>
        </div>

        {/* One-Tap Presets */}
        <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5">
          {unit === 'm'
            ? GEOFENCE_PRESETS_M.map((preset) => {
                const active = numericRadiusM === preset;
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
              })
            : GEOFENCE_PRESETS_KM.map((km) => {
                const meters = km * 1000;
                const active = Math.abs(numericRadiusM - meters) < 10;
                return (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeRadius(String(meters))}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                      active ? 'mct-btn-primary' : 'mct-btn-ghost text-slate-300'
                    }`}
                  >
                    {km}km
                  </button>
                );
              })}
        </div>
      </div>
    </div>
  );
};
