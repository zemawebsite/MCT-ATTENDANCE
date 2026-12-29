import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, Search, X } from 'lucide-react';
import { formatDistance } from '../lib/geo';

interface InteractiveMapPickerProps {
  lat: number;
  lng: number;
  radiusM: number;
  onChangeCoords: (lat: number, lng: number) => void;
  heightClass?: string;
}

interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

function getPrimaryHex(): string {
  if (typeof window === 'undefined') return '#0284c7';
  const el = document.querySelector('[data-portal]') || document.documentElement;
  const val = getComputedStyle(el).getPropertyValue('--mct-primary').trim();
  return val || '#0284c7';
}

function zoomForRadius(radiusM: number): number {
  if (radiusM <= 120) return 17;
  if (radiusM <= 350) return 16;
  if (radiusM <= 800) return 15;
  if (radiusM <= 2000) return 14;
  if (radiusM <= 5000) return 13;
  if (radiusM <= 12000) return 11;
  if (radiusM <= 30000) return 10;
  return 9;
}

export const InteractiveMapPicker: React.FC<InteractiveMapPickerProps> = ({
  lat,
  lng,
  radiusM,
  onChangeCoords,
  heightClass = 'h-56 sm:h-64',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const lastCenterRef = useRef<string>('');
  const lastRadiusRef = useRef<number>(radiusM);
  const onChangeRef = useRef(onChangeCoords);
  onChangeRef.current = onChangeCoords;

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const primaryColor = getPrimaryHex();
    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: zoomForRadius(radiusM),
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'mct-map-pin-icon',
      html: `<div style="width:20px;height:20px;border-radius:9999px;background:${primaryColor};border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.45);"></div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });

    const circle = L.circle([lat, lng], {
      radius: Math.max(15, radiusM),
      color: primaryColor,
      weight: 2,
      fillColor: primaryColor,
      fillOpacity: 0.16,
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    const emitPosition = (nextLat: number, nextLng: number) => {
      const fLat = Number(nextLat.toFixed(6));
      const fLng = Number(nextLng.toFixed(6));
      lastCenterRef.current = `${fLat},${fLng}`;
      marker.setLatLng([fLat, fLng]);
      circle.setLatLng([fLat, fLng]);
      onChangeRef.current(fLat, fLng);
    };

    map.on('click', (e: L.LeafletMouseEvent) => {
      emitPosition(e.latlng.lat, e.latlng.lng);
    });

    marker.on('drag', () => {
      const p = marker.getLatLng();
      circle.setLatLng(p);
    });

    marker.on('dragend', () => {
      const p = marker.getLatLng();
      emitPosition(p.lat, p.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;
    lastCenterRef.current = `${lat},${lng}`;

    // Ensure proper tile sizing inside modals/animated containers
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  // Sync external lat/lng changes (GPS lock, paste, place search)
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker || !circle) return;

    const primaryColor = getPrimaryHex();
    circle.setStyle({ color: primaryColor, fillColor: primaryColor });

    const key = `${Number(lat.toFixed(6))},${Number(lng.toFixed(6))}`;
    marker.setLatLng([lat, lng]);
    circle.setLatLng([lat, lng]);

    if (key !== lastCenterRef.current) {
      lastCenterRef.current = key;
      map.setView([lat, lng], Math.max(map.getZoom(), zoomForRadius(radiusM)), {
        animate: true,
      });
    }
  }, [lat, lng]);

  // Sync live radius updates & auto-zoom out if circle overflows viewport
  useEffect(() => {
    const map = mapRef.current;
    const circle = circleRef.current;
    if (!map || !circle) return;

    const safeR = Math.max(15, radiusM);
    circle.setRadius(safeR);

    if (Math.abs(safeR - lastRadiusRef.current) >= 1) {
      lastRadiusRef.current = safeR;
      try {
        const bounds = circle.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18, animate: true });
        }
      } catch {
        map.setZoom(zoomForRadius(safeR));
      }
    }
  }, [radiusM]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    setResults([]);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Place search unavailable right now.');
      const data = (await res.json()) as SearchResult[];
      if (!data || data.length === 0) {
        setSearchError('No matching place found. Try a broader town or landmark name.');
      } else {
        setResults(data);
      }
    } catch {
      setSearchError('Could not search places right now. You can still pan & tap the map.');
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item: SearchResult) => {
    const nextLat = Number(parseFloat(item.lat).toFixed(6));
    const nextLng = Number(parseFloat(item.lon).toFixed(6));
    if (!Number.isFinite(nextLat) || !Number.isFinite(nextLng)) return;
    lastCenterRef.current = '';
    onChangeCoords(nextLat, nextLng);
    setResults([]);
    setQuery(item.display_name.split(',').slice(0, 2).join(', '));
    mapRef.current?.setView([nextLat, nextLng], Math.max(15, zoomForRadius(radiusM)), {
      animate: true,
    });
  };

  return (
    <div className="space-y-2">
      {/* Place Search Bar */}
      <div className="relative">
        <div className="flex gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder="Search street, town, campus, or landmark..."
              className="w-full min-w-0 pl-8 pr-7 py-1.5 rounded-lg mct-input text-[11px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                  setSearchError(null);
                }}
                aria-label="Clear place search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={searching || !query.trim()}
            onClick={() => void handleSearch()}
            className="px-2.5 py-1.5 rounded-lg mct-btn-tinted text-[11px] font-semibold shrink-0 inline-flex items-center gap-1"
          >
            {searching ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Find'}
          </button>
        </div>

        {searchError && (
          <p className="text-[10px] text-rose-400 mt-1 px-0.5">{searchError}</p>
        )}

        {results.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 z-[500] rounded-xl mct-surface shadow-2xl overflow-hidden divide-y divide-white/5 max-h-48 overflow-y-auto">
            {results.map((r) => (
              <button
                key={r.place_id}
                type="button"
                onClick={() => handlePickResult(r)}
                className="w-full text-left px-3 py-2 text-[11px] text-slate-200 hover:bg-white/[0.06] cursor-pointer leading-snug"
              >
                {r.display_name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Map Container */}
      <div className="relative rounded-xl overflow-hidden border mct-border-primary isolate z-0">
        <div ref={containerRef} className={`w-full ${heightClass} mct-leaflet-container`} />
        <div className="pointer-events-none absolute bottom-2 left-2 z-[400] px-2.5 py-1 rounded-lg mct-surface text-[10px] font-semibold text-white shadow-lg">
          Tap or drag pin • Spread: <span className="mct-text-primary font-mono">{formatDistance(radiusM)}</span>
        </div>
      </div>
    </div>
  );
};
