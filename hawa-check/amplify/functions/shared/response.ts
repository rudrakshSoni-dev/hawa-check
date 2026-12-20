import { COMPLEXES, StationIndex, cellCentre, cellId, nearestComplexes, type Complex } from './geo';
import { aqi } from './naqi';
import {
  PARAMS,
  estimateGround,
  freshness,
  haversineKm,
  nowStatus,
  recommend,
  type ForecastPoint,
  type Freshness,
  type GroundEstimate,
  type Reading,
  type Station,
} from './score';
import { expandForecast, type Snapshot } from './sources';

export const NEAR_RADIUS_KM = 25;
const NEAR_MAX = 8;
const FALLBACK_RADIUS_KM = 75;
const FALLBACK_MAX = 5;

interface Opts {
  mode: 'live' | 'replay';
  suspended?: boolean;
  note?: string;
}

export type MapStation = Station & {
  pm25?: number;
  pm10?: number;
  aqi?: number;
  observedAt?: string;
  ageH?: number;
  freshness?: Freshness;
};

const ATTRIBUTION = [
  'Station data: OpenAQ (openaq.org), originally from CPCB/SPCBs and other providers',
  'Forecast: Copernicus Atmosphere Monitoring Service (CAMS) via Open-Meteo (open-meteo.com), CC BY 4.0',
  'Sports complexes: © OpenStreetMap contributors, ODbL',
  'Estimation method and CAMS correction: HazeBusters (github.com/ASR222/hazebusters)',
];

/** Per-snapshot helpers: station index and expanded forecasts, built once. */
function context(snap: Snapshot) {
  const index = new StationIndex(snap.stations, snap.readings);
  const cache = new Map<string, ForecastPoint[]>();
  const forecast = (lat: number, lon: number) => {
    const id = cellId(lat, lon);
    let f = cache.get(id);
    if (!f) cache.set(id, (f = expandForecast(snap.forecasts[id])));
    return f;
  };
  const estimate = (id: string, name: string, lat: number, lon: number, now: Date, fc = forecast(lat, lon)) => {
    const near = index.near(lat, lon, PARAMS.crossCheckKm);
    return estimateGround({ id, name, lat, lon }, near.stations, near.readings, fc, now);
  };
  return { index, estimate };
}

function mapStations(stations: Station[], readings: Reading[], now: Date): MapStation[] {
  const latest = new Map<string, Reading>();
  for (const r of readings) {
    const prev = latest.get(r.stationId);
    if (!prev || r.observedAt > prev.observedAt) latest.set(r.stationId, r);
  }
  return stations.map((s) => {
    const r = latest.get(s.id);
    if (!r) return s;
    const ageH = Math.max(0, (now.getTime() - Date.parse(r.observedAt)) / 3_600_000);
    const value = aqi(r.pm25, r.pm10);
    return {
      ...s,
      pm25: r.pm25,
      pm10: r.pm10,
      aqi: value === undefined ? undefined : Math.round(value),
      observedAt: r.observedAt,
      ageH,
      freshness: freshness(ageH),
    };
  });
}

function statusNow(g: GroundEstimate, now: Date, suspended: boolean) {
  const s = nowStatus(g, now);
  return s && suspended ? { ...s, action: 'Indoors' as const } : s;
}

function nearestCellForecast(snap: Snapshot, lat: number, lon: number): ForecastPoint[] {
  let best: string | undefined;
  let bestD = Infinity;
  for (const id of Object.keys(snap.forecasts)) {
    const c = cellCentre(id);
    const d = haversineKm(lat, lon, c.lat, c.lon);
    if (d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best ? expandForecast(snap.forecasts[best]) : [];
}

/** Every sports complex in India: is it OK to play now, and when is best today? */
export function buildMapResponse(snap: Snapshot, now: Date, opts: Opts) {
  const { estimate } = context(snap);
  const suspended = !!opts.suspended;
  const complexes = COMPLEXES.map((c) => {
    const g = estimate(c.id, c.name, c.lat, c.lon, now);
    const s = statusNow(g, now, suspended);
    const best = recommend([g], now, { suspended }).best;
    return {
      id: c.id,
      name: c.name,
      kind: c.kind,
      sport: c.sport,
      lat: c.lat,
      lon: c.lon,
      level: g.confidence.level,
      now: s && { action: s.action, category: s.category, value: s.value },
      best: best && { start: best.start, end: best.end, action: best.action, category: best.category },
    };
  });
  return {
    mode: opts.mode,
    note: opts.note,
    snapshotAt: snap.fetchedAt,
    generatedAt: now.toISOString(),
    suspended,
    complexes,
    stations: mapStations(snap.stations, snap.readings, now),
    attribution: ATTRIBUTION,
  };
}

/**
 * A chosen point (the user's location or a tap on the map): how is the air
 * right here, and which nearby sports complex is the best bet, and when?
 * `pointForecast` covers points whose grid cell has no complex in it.
 */
export function buildNearResponse(
  snap: Snapshot,
  lat: number,
  lon: number,
  now: Date,
  opts: Opts,
  pointForecast?: ForecastPoint[],
) {
  const { index, estimate } = context(snap);
  const suspended = !!opts.suspended;

  // A point whose cell holds no complex has no stored forecast: use one
  // fetched for it, else the nearest stored cell's.
  const own = expandForecast(snap.forecasts[cellId(lat, lon)]);
  const fc = own.length ? own : pointForecast?.length ? pointForecast : nearestCellForecast(snap, lat, lon);
  const here = estimate('here', 'Your spot', lat, lon, now, fc);

  let nearby = nearestComplexes(lat, lon, NEAR_RADIUS_KM, NEAR_MAX);
  if (!nearby.length) nearby = nearestComplexes(lat, lon, FALLBACK_RADIUS_KM, FALLBACK_MAX);
  const estimates = nearby.map((c) => estimate(c.id, c.name, c.lat, c.lon, now));
  const rec = recommend(estimates, now, { suspended });

  const reach = Math.max(NEAR_RADIUS_KM, ...nearby.map((c) => c.distanceKm)) + PARAMS.maxStationKm;
  const near = index.near(lat, lon, reach);

  return {
    mode: opts.mode,
    note: opts.note,
    snapshotAt: snap.fetchedAt,
    point: { lat, lon },
    radiusKm: NEAR_RADIUS_KM,
    here: { ...here, now: statusNow(here, now, suspended) },
    complexes: nearby.map((c): Complex & { distanceKm: number } => c),
    params: PARAMS,
    stations: mapStations(near.stations, near.readings, now),
    ...rec,
    attribution: ATTRIBUTION,
  };
}

export type ApiResponse = ReturnType<typeof buildNearResponse>;
export type MapResponse = ReturnType<typeof buildMapResponse>;
export type MapComplex = MapResponse['complexes'][number];
