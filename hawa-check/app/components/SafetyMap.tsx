'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { extendLeaflet } from '@india-boundary-corrector/leaflet-layer';
import { useEffect, useRef } from 'react';
import { Circle, CircleMarker, MapContainer, Popup, Tooltip, ZoomControl, useMap, useMapEvents } from 'react-leaflet';
import type { MapComplex, MapStation } from '@/amplify/functions/shared/response';
import { verdict, type Profile } from '@/amplify/functions/shared/naqi';
import { INDIA_BBOX } from '@/amplify/functions/shared/india';
import { LEVEL_OPACITY, SAFETY } from './Planner';

// Open on the whole of India, Ladakh to Kanyakumari; quarter zoom steps let it fill the pane.
const INDIA_BOUNDS: [[number, number], [number, number]] = [
  [INDIA_BBOX.south + 1.5, INDIA_BBOX.west],
  [INDIA_BBOX.north - 0.5, INDIA_BBOX.east],
];
const UNKNOWN = '#9e9e9e';

interface Point {
  lat: number;
  lon: number;
}

extendLeaflet(L);

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * OpenStreetMap tiles redrawn with India's official boundary (Survey of India):
 * all of Jammu & Kashmir and Ladakh, including PoK, Gilgit-Baltistan and Aksai
 * Chin, and Arunachal Pradesh. The correction lines come from a PMTiles file
 * copied into public/ by `npm run boundary-data`; if it fails to load, the
 * plain tiles still show.
 */
function IndiaTiles() {
  const map = useMap();
  useEffect(() => {
    const layer = L.tileLayer
      .indiaBoundaryCorrected(OSM_TILES, {
        layerConfig: 'osm-carto',
        pmtilesUrl: `${process.env.NEXT_PUBLIC_BASE_PATH}/india_boundary_corrections.pmtiles`,
        crossOrigin: 'anonymous',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Boundaries of India as per Survey of India (<a href="https://github.com/ramSeraph/india_boundary_corrector">india_boundary_corrector</a>)',
      })
      .on('correctionerror', (e) => {
        // tiles cancelled mid-load (panning, or React remounting in dev) abort harmlessly
        const err = (e as unknown as { error: Error }).error;
        if (err?.name !== 'AbortError') console.warn('India boundary corrections unavailable:', err);
      })
      .addTo(map);
    return () => {
      layer.remove();
    };
  }, [map]);
  return null;
}

function ClickToPick({ onPick }: { onPick: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * Keep the whole of India in view while the pane settles: the map mounts after
 * the page lays out, so its first fit can be made at the wrong size. Stops as
 * soon as the user moves the map or a spot is chosen.
 */
function FitIndia({ active }: { active: boolean }) {
  const map = useMap();
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => {
    const el = map.getContainer();
    let touched = false;
    const touch = () => (touched = true);
    el.addEventListener('pointerdown', touch);
    el.addEventListener('wheel', touch, { passive: true });
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
      if (!touched && activeRef.current) map.fitBounds(INDIA_BOUNDS, { animate: false });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      el.removeEventListener('pointerdown', touch);
      el.removeEventListener('wheel', touch);
    };
  }, [map]);
  return null;
}

function FlyTo({ point }: { point: Point | null }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.flyTo([point.lat, point.lon], Math.max(map.getZoom(), 11), { duration: 0.8 });
  }, [map, point]);
  return null;
}

export default function SafetyMap({
  complexes,
  stations,
  point,
  radiusKm,
  nearby,
  profile,
  suspended,
  onPick,
}: {
  complexes: MapComplex[];
  stations: MapStation[];
  point: Point | null;
  radiusKm: number;
  nearby: Set<string>;
  profile: Profile;
  suspended: boolean;
  onPick: (lat: number, lon: number) => void;
}) {
  return (
    <MapContainer bounds={INDIA_BOUNDS} zoomSnap={0.25} minZoom={4} preferCanvas className="h-full w-full" worldCopyJump={false} zoomControl={false}>
      <ZoomControl position="bottomright" />
      <IndiaTiles />
      <ClickToPick onPick={onPick} />
      <FitIndia active={!point} />
      <FlyTo point={point} />

      {stations.map((s) => (
        <CircleMarker
          key={s.id}
          center={[s.lat, s.lon]}
          radius={2.5}
          bubblingMouseEvents={false}
          pathOptions={{ color: '#37474f', weight: 1, fillColor: '#eceff1', fillOpacity: s.freshness === 'Old' || !s.freshness ? 0.3 : 0.9 }}
        >
          {/* a popup opens on tap, so station details work on phones too */}
          <Popup>
            {s.name}
            <br />
            {s.aqi !== undefined
              ? `AQI ${s.aqi} (${[s.pm25 !== undefined && `PM2.5 ${Math.round(s.pm25)}`, s.pm10 !== undefined && `PM10 ${Math.round(s.pm10)}`].filter(Boolean).join(', ')} µg/m³) · ${s.freshness} (${s.ageH!.toFixed(1)} h ago)`
              : 'no recent report'}
          </Popup>
        </CircleMarker>
      ))}

      {complexes.map((c) => {
        const act = c.now && verdict(c.now.value, profile, suspended);
        const color = act ? SAFETY[act].color : UNKNOWN;
        const opacity = LEVEL_OPACITY[c.level];
        const isNear = nearby.has(c.id);
        return (
          <CircleMarker
            key={c.id}
            center={[c.lat, c.lon]}
            radius={isNear ? 8 : 5}
            bubblingMouseEvents={false}
            eventHandlers={{ click: () => onPick(c.lat, c.lon) }}
            pathOptions={{
              color: isNear ? '#111' : color,
              weight: isNear ? 2 : 1,
              opacity,
              fillColor: color,
              fillOpacity: 0.85 * opacity,
            }}
          >
            <Tooltip>
              <b>{c.name}</b>
              <br />
              {c.now && act ? `${SAFETY[act].label} now (${c.now.category}), ${c.level.toLowerCase()} confidence` : 'No forecast'}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {point && (
        <>
          <Circle
            center={[point.lat, point.lon]}
            radius={radiusKm * 1000}
            interactive={false}
            pathOptions={{ color: '#161a18', weight: 1.5, dashArray: '2 6', fillOpacity: 0.05 }}
          />
          <CircleMarker
            center={[point.lat, point.lon]}
            radius={9}
            interactive={false}
            pathOptions={{ color: '#fff', weight: 3, fillColor: '#161a18', fillOpacity: 1 }}
          />
        </>
      )}
    </MapContainer>
  );
}
