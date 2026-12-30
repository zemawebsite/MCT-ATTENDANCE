import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDistance } from '../lib/geo';

interface InteractiveMapPickerProps {
  lat: number;
  lng: number;
  radiusM: number;
  onChangeCoords: (lat: number, lng: number) => void;
  heightClass?: string;
}

function getPrimaryHex(): string {
  if (typeof window === 'undefined') return '#0284c7';
  const el = document.querySelector('[data-portal]') || document.documentElement;
  const val = getComputedStyle(el).getPropertyValue('--mct-primary').trim();
  return val || '#0284c7';
}

function zoomForRadius(radiusM: number): number {
  if (radiusM <= 25) return 19;
  if (radiusM <= 65) return 18;
  if (radiusM <= 160) return 17;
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
      radius: Math.max(5, radiusM),
      color: primaryColor,
      weight: 2,
      fillColor: primaryColor,
      fillOpacity: 0.18,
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

  // Sync external lat/lng changes (GPS lock or coordinate edit)
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker || !circle) return;

    const primaryColor = getPrimaryHex();
    circle.setStyle({ color: primaryColor, fillColor: primaryColor });

    const fLat = Number(lat.toFixed(6));
    const fLng = Number(lng.toFixed(6));
    const key = `${fLat},${fLng}`;
    marker.setLatLng([fLat, fLng]);
    circle.setLatLng([fLat, fLng]);

    if (key !== lastCenterRef.current) {
      lastCenterRef.current = key;
      map.setView([fLat, fLng], Math.max(map.getZoom(), zoomForRadius(radiusM)), {
        animate: true,
      });
    }
  }, [lat, lng]);

  // Sync live radius updates & auto-zoom cleanly to show exact coverage ring
  useEffect(() => {
    const map = mapRef.current;
    const circle = circleRef.current;
    if (!map || !circle) return;

    const safeR = Math.max(5, radiusM);
    circle.setRadius(safeR);

    if (Math.abs(safeR - lastRadiusRef.current) >= 1) {
      lastRadiusRef.current = safeR;
      try {
        const bounds = circle.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [28, 28], maxZoom: 19, animate: true });
        }
      } catch {
        map.setZoom(zoomForRadius(safeR));
      }
    }
  }, [radiusM]);

  return (
    <div className="relative rounded-xl overflow-hidden border mct-border-primary isolate z-0">
      <div ref={containerRef} className={`w-full ${heightClass} mct-leaflet-container`} />
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] px-2.5 py-1 rounded-lg mct-surface text-[10px] font-semibold text-white shadow-lg">
        Tap or drag pin • Spread:{' '}
        <span className="mct-text-primary font-mono">{formatDistance(radiusM)}</span>
      </div>
    </div>
  );
};
