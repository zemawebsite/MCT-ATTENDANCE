import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Loader2,
  Map as MapIcon,
  MapPin,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import {
  capturePrecisionPosition,
  clampRadiusMeters,
  computeIndoorGraceMeters,
  formatDistance,
  GEOFENCE_MAX_RADIUS_M,
  GEOFENCE_MIN_RADIUS_M,
  GEOFENCE_PRESETS_KM,
  GEOFENCE_PRESETS_M,
  gpsQualityLabel,
  isLikelyDesktopDevice,
  type GeoFix,
} from '../lib/geo';
import type { SavedVenue } from '../types';

const InteractiveMapPicker = lazy(() =>
  import('./InteractiveMapPicker').then((m) => ({ default: m.InteractiveMapPicker }))
);

interface GeofenceControlCardProps {
  gpsLat: string;
  gpsLng: string;
  radiusM: string;
  venueName?: string;
  savedVenues?: SavedVenue[];
  onChangeLat: (v: string) => void;
  onChangeLng: (v: string) => void;
  onChangeRadius: (v: string) => void;
  onChangeVenueName?: (v: string) => void;
  onSaveVenue?: (venue: {
    name: string;
    gps_lat: number;
    gps_lng: number;
    geofence_radius_m: number;
  }) => Promise<boolean>;
  onDeleteVenue?: (venueId: string) => Promise<void>;
  onInstantRadiusCommit?: (meters: number) => Promise<void>;
  onCaptureFeedback?: (msg: string, isWarning?: boolean) => void;
  compact?: boolean;
}

function describeRadiusScale(radius: number): string {
  if (radius <= 15) return 'Exact desk / front row';
  if (radius <= 30) return 'Single small classroom';
  if (radius <= 50) return 'Standard lecture hall';
  if (radius <= 100) return 'Large hall / twin rooms';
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
  venueName,
  savedVenues = [],
  onChangeLat,
  onChangeLng,
  onChangeRadius,
  onChangeVenueName,
  onSaveVenue,
  onDeleteVenue,
  onInstantRadiusCommit,
  onCaptureFeedback,
  compact = false,
}) => {
  const initialMeters = clampRadiusMeters(radiusM, 50);
  const [unit, setUnit] = useState<'m' | 'km'>(() => (initialMeters >= 1000 ? 'km' : 'm'));
  const [draftRadius, setDraftRadius] = useState<string>(() =>
    initialMeters >= 1000 ? String(Number((initialMeters / 1000).toFixed(2))) : String(initialMeters)
  );
  const [isEditingInput, setIsEditingInput] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [locking, setLocking] = useState(false);
  const [liveFix, setLiveFix] = useState<GeoFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [pinNote, setPinNote] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [savingVenue, setSavingVenue] = useState(false);
  const [activeVenueId, setActiveVenueId] = useState<string | null>(null);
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

  const numericRadiusM = clampRadiusMeters(radiusM, 50);
  const maxIndoorGrace = computeIndoorGraceMeters(999, numericRadiusM);
  const isDesktop = isLikelyDesktopDevice();

  // Keep text draft synced whenever radiusM changes externally (presets, slider, saved venue)
  useEffect(() => {
    if (isEditingInput) return;
    setDraftRadius(
      unit === 'km'
        ? String(Number((numericRadiusM / 1000).toFixed(2)))
        : String(numericRadiusM)
    );
  }, [numericRadiusM, unit, isEditingInput]);

  const applyMeters = (meters: number, commitLive = false) => {
    const safe = Math.max(GEOFENCE_MIN_RADIUS_M, Math.min(GEOFENCE_MAX_RADIUS_M, Math.round(meters)));
    onChangeRadius(String(safe));
    if (commitLive && onInstantRadiusCommit) {
      void onInstantRadiusCommit(safe);
    }
  };

  const handleUnitChange = (next: 'm' | 'km') => {
    setUnit(next);
    setIsEditingInput(false);
    if (next === 'km' && numericRadiusM < 500) {
      applyMeters(1000, false);
    } else if (next === 'm' && numericRadiusM >= 1000) {
      applyMeters(50, false);
    }
  };

  const handleDraftChange = (raw: string) => {
    // Allow clearing & typing digits freely without fighting the keyboard!
    if (unit === 'm' && raw !== '' && !/^\d+$/.test(raw)) return;
    if (unit === 'km' && raw !== '' && !/^\d*\.?\d*$/.test(raw)) return;
    setDraftRadius(raw);
    const val = parseFloat(raw);
    if (Number.isFinite(val) && val > 0) {
      const meters = unit === 'km' ? Math.round(val * 1000) : Math.round(val);
      if (meters >= GEOFENCE_MIN_RADIUS_M && meters <= GEOFENCE_MAX_RADIUS_M) {
        onChangeRadius(String(meters));
      }
    }
  };

  const commitDraftInput = (commitToServer: boolean) => {
    setIsEditingInput(false);
    const val = parseFloat(draftRadius);
    if (!Number.isFinite(val) || val <= 0) {
      setDraftRadius(
        unit === 'km' ? String(Number((numericRadiusM / 1000).toFixed(2))) : String(numericRadiusM)
      );
      return;
    }
    const meters = unit === 'km' ? Math.round(val * 1000) : Math.round(val);
    const safe = Math.max(GEOFENCE_MIN_RADIUS_M, Math.min(GEOFENCE_MAX_RADIUS_M, meters));
    setDraftRadius(unit === 'km' ? String(Number((safe / 1000).toFixed(2))) : String(safe));
    applyMeters(safe, commitToServer);
  };

  const handleLockGps = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLocking(true);
    setGpsError(null);
    setPinNote(null);
    setActiveVenueId(null);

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

  const handleMapCoordsChange = (nextLat: number, nextLng: number) => {
    onChangeLat(nextLat.toFixed(6));
    onChangeLng(nextLng.toFixed(6));
    setLiveFix(null);
    setGpsError(null);
    setActiveVenueId(null);
    setPinNote(`Pinned exact spot on map: ${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}`);
  };

  const handleSelectVenue = (venue: SavedVenue) => {
    setActiveVenueId(venue.id);
    setLiveFix(null);
    setGpsError(null);
    onChangeLat(Number(venue.gps_lat).toFixed(6));
    onChangeLng(Number(venue.gps_lng).toFixed(6));
    onChangeRadius(String(venue.geofence_radius_m));
    setUnit(venue.geofence_radius_m >= 1000 ? 'km' : 'm');
    onChangeVenueName?.(venue.name);
    setPinNote(`Loaded saved hall: ${venue.name} (${formatDistance(venue.geofence_radius_m)})`);
    onCaptureFeedback?.(`Loaded saved location: ${venue.name}`);
  };

  const handleConfirmSaveVenue = async () => {
    if (!onSaveVenue || !hasValidCoords) return;
    const trimmed = saveName.trim();
    if (!trimmed) {
      onCaptureFeedback?.('Enter a name for this hall/location first.', true);
      return;
    }
    setSavingVenue(true);
    try {
      const ok = await onSaveVenue({
        name: trimmed,
        gps_lat: Number(parsedLat.toFixed(6)),
        gps_lng: Number(parsedLng.toFixed(6)),
        geofence_radius_m: numericRadiusM,
      });
      if (ok) {
        onChangeVenueName?.(trimmed);
        setSaveOpen(false);
        setSaveName('');
        setPinNote(`Saved "${trimmed}" to reusable hall locations!`);
      }
    } finally {
      setSavingVenue(false);
    }
  };

  return (
    <div className={`rounded-2xl mct-inset ${compact ? 'p-3' : 'p-3.5'} space-y-3`}>
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 mct-text-primary shrink-0" />
          Exact Location Pin &amp; Spread
        </span>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg mct-btn-ghost text-[10.5px] font-semibold"
          >
            <MapIcon className="w-3 h-3" />
            {showMap ? 'Hide Map' : 'Show Map'}
            {showMap ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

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

      {/* Saved Locations Picker (1-Tap Switch Between Multiple Saved Halls!) */}
      {(savedVenues.length > 0 || onSaveVenue) && (
        <div className="rounded-xl mct-surface p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10.5px] font-semibold text-slate-300 flex items-center gap-1.5">
              <Bookmark className="w-3 h-3 mct-text-primary shrink-0" />
              Saved Locations ({savedVenues.length})
            </span>

            {onSaveVenue && !saveOpen && (
              <button
                type="button"
                disabled={!hasValidCoords}
                onClick={() => {
                  setSaveName(venueName?.trim() || '');
                  setSaveOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg mct-btn-tinted text-[10.5px] font-semibold disabled:opacity-45"
              >
                <BookmarkPlus className="w-3 h-3" />
                Save This Location
              </button>
            )}
          </div>

          {/* Inline Save Location Form */}
          {saveOpen && onSaveVenue && (
            <div className="flex items-center gap-1.5">
              <input
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleConfirmSaveVenue();
                  }
                }}
                placeholder="Hall name (e.g. MCT Hall A, Lab 2)"
                autoFocus
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg mct-input text-[11px]"
              />
              <button
                type="button"
                disabled={savingVenue}
                onClick={() => void handleConfirmSaveVenue()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg mct-btn-primary text-[11px] font-semibold shrink-0"
              >
                {savingVenue ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                Save
              </button>
              <button
                type="button"
                onClick={() => setSaveOpen(false)}
                aria-label="Cancel save location"
                className="p-1.5 rounded-lg mct-btn-ghost shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Selectable Saved Location Chips */}
          {savedVenues.length > 0 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5">
              {savedVenues.map((v) => {
                const isSelected =
                  activeVenueId === v.id ||
                  (Math.abs(parsedLat - v.gps_lat) < 0.00001 &&
                    Math.abs(parsedLng - v.gps_lng) < 0.00001);
                return (
                  <div
                    key={v.id}
                    className={`inline-flex items-center rounded-lg border shrink-0 overflow-hidden ${
                      isSelected ? 'mct-bg-primary-soft mct-border-primary' : 'mct-inset'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectVenue(v)}
                      className="px-2.5 py-1.5 text-left flex items-center gap-1.5 cursor-pointer"
                    >
                      <span
                        className={`text-[11px] font-semibold whitespace-nowrap ${
                          isSelected ? 'mct-text-primary' : 'text-slate-200'
                        }`}
                      >
                        {v.name}
                      </span>
                      <span className="text-[9.5px] font-mono text-slate-400">
                        {formatDistance(v.geofence_radius_m)}
                      </span>
                    </button>
                    {onDeleteVenue && (
                      <button
                        type="button"
                        title={`Remove saved location ${v.name}`}
                        onClick={() => {
                          if (window.confirm(`Remove saved location "${v.name}"?`)) {
                            void onDeleteVenue(v.id);
                          }
                        }}
                        className="pr-2 pl-0.5 py-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[10px] text-slate-400">
              Lock or drag a pin to your hall, then tap <strong>Save This Location</strong> to reuse it in 1 tap.
            </p>
          )}
        </div>
      )}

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
                    <strong>Drag the pin below to your exact building</strong> — or tap{' '}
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
      {!liveFix && !locking && isDesktop && savedVenues.length === 0 && (
        <div className="rounded-xl px-2.5 py-2 text-[10.5px] mct-surface text-slate-400 flex items-start gap-2 leading-snug">
          <AlertTriangle className="w-3.5 h-3.5 mct-text-primary shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-200">On a PC/laptop?</strong>{' '}
            <strong>Drag the pin directly onto your exact spot</strong> on the map below (phones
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

      {/* Lazy-Loaded Interactive Drag-to-Pin Map */}
      {showMap && hasValidCoords && (
        <Suspense
          fallback={
            <div className="h-56 sm:h-64 rounded-xl mct-surface flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin mct-text-primary" />
              Loading interactive map...
            </div>
          }
        >
          <InteractiveMapPicker
            lat={parsedLat}
            lng={parsedLng}
            radiusM={numericRadiusM}
            onChangeCoords={handleMapCoordsChange}
          />
        </Suspense>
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
              setActiveVenueId(null);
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
              setActiveVenueId(null);
            }}
            placeholder="7.537800"
            inputMode="decimal"
            className="w-full min-w-0 px-2.5 py-2 rounded-lg mct-input text-[11px] font-mono"
          />
        </div>
      </div>

      {pinNote && <p className="text-[10px] mct-text-primary px-0.5">{pinNote}</p>}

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
              type="text"
              inputMode={unit === 'km' ? 'decimal' : 'numeric'}
              value={draftRadius}
              onFocus={() => setIsEditingInput(true)}
              onChange={(e) => handleDraftChange(e.target.value)}
              onBlur={() => commitDraftInput(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraftInput(true);
                }
              }}
              placeholder={unit === 'km' ? '1' : '30'}
              aria-label={`Coverage radius in ${unit}`}
              className="w-20 px-2 py-1 rounded-lg mct-input text-xs font-mono text-right mct-text-primary font-bold"
            />
            <span className="text-[11px] font-semibold text-slate-400">{unit}</span>
          </div>
        </div>

        <input
          type="range"
          min={unit === 'km' ? 0.5 : 10}
          max={unit === 'km' ? 100 : 200}
          step={unit === 'km' ? 0.5 : 5}
          value={
            unit === 'km'
              ? Math.min(100, Math.max(0.5, numericRadiusM / 1000))
              : Math.min(200, Math.max(10, numericRadiusM))
          }
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            if (!Number.isFinite(val)) return;
            const m = unit === 'km' ? Math.round(val * 1000) : Math.round(val);
            setIsEditingInput(false);
            applyMeters(m, false);
          }}
          onMouseUp={() => {
            if (onInstantRadiusCommit) void onInstantRadiusCommit(numericRadiusM);
          }}
          onTouchEnd={() => {
            if (onInstantRadiusCommit) void onInstantRadiusCommit(numericRadiusM);
          }}
          className="w-full h-1.5 rounded-lg cursor-pointer"
          style={{ accentColor: 'var(--mct-primary)' }}
        />

        <div className="text-[10px] text-slate-400 leading-tight flex items-center justify-between gap-2 flex-wrap">
          <span>
            <strong className="text-slate-200">{describeRadiusScale(numericRadiusM)}</strong> •
            max indoor GPS buffer +{maxIndoorGrace}m
          </span>
          <span className="font-mono mct-text-primary font-semibold">
            {formatDistance(numericRadiusM)} radius
          </span>
        </div>

        {/* One-Tap Presets: 10, 20, 30, 40, 50, 75, 100 (instant live save when editing!) */}
        <div className="flex items-center gap-1.5 overflow-x-auto mct-no-scrollbar pb-0.5">
          {unit === 'm'
            ? GEOFENCE_PRESETS_M.map((preset) => {
                const active = numericRadiusM === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setIsEditingInput(false);
                      applyMeters(preset, true);
                    }}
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
                    onClick={() => {
                      setIsEditingInput(false);
                      applyMeters(meters, true);
                    }}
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
