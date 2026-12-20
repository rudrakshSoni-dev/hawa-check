// Fetches every live PM2.5/PM10 station in India with its latest readings
// (OpenAQ v3) and the hourly forecast (Open-Meteo, CAMS) for each grid cell
// that holds a sports complex, and bundles them into one snapshot.

import { cellCentre } from './geo';
import type { ForecastPoint, Reading, Station } from './score';

/** Hourly series from `start` (epoch seconds), one value per hour; null = missing. */
export interface CompactForecast {
  start: number;
  pm25: (number | null)[];
  pm10?: (number | null)[]; // absent in snapshots recorded before PM10 was added
}

export interface Snapshot {
  fetchedAt: string;
  forecastAt: string; // when the forecasts were last refreshed
  stations: Station[];
  readings: Reading[];
  forecasts: Record<string, CompactForecast>; // by grid cell id
}

const OPENAQ = 'https://api.openaq.org/v3';
const OPEN_METEO = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const PM25_PARAMETER_ID = 2;
const PM10_PARAMETER_ID = 1;
// Readings from a station's PM2.5 and PM10 sensors are one reading when this close in time.
const PAIR_WITHIN_MS = 3_600_000;
const PAGE = 1000;
const DEAD_AFTER_MS = 2 * 86_400_000; // skip locations silent for 2+ days
const FORECAST_CHUNK = 50;

interface OpenAQLocation {
  id: number;
  name: string;
  isMonitor: boolean;
  coordinates: { latitude: number; longitude: number };
  provider?: { name: string };
  sensors: { id: number; parameter: { id: number; name: string } }[];
  datetimeLast?: { utc: string } | null;
}

interface OpenAQLatest {
  datetime: { utc: string };
  value: number;
  sensorsId: number;
}

let rateRemaining: string | null = null;

/** OpenAQ's x-ratelimit-remaining after the most recent call. */
export const openaqRateRemaining = () => rateRemaining;

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers });
    if (url.startsWith(OPENAQ)) rateRemaining = res.headers.get('x-ratelimit-remaining') ?? rateRemaining;
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    throw new Error(`${res.status} ${res.statusText} for ${url.split('?')[0]}`);
  }
}

export interface LocatedStation {
  station: Station;
  pm25SensorId?: number;
  pm10SensorId?: number;
}

export async function indiaStations(apiKey: string): Promise<LocatedStation[]> {
  const headers = { 'X-API-Key': apiKey };
  const out: LocatedStation[] = [];
  for (let page = 1; ; page++) {
    const { results } = await getJson<{ results: OpenAQLocation[] }>(
      `${OPENAQ}/locations?iso=IN&parameters_id=${PM25_PARAMETER_ID},${PM10_PARAMETER_ID}&limit=${PAGE}&page=${page}`,
      headers,
    );
    for (const loc of results) {
      const pm25 = loc.sensors.find((s) => s.parameter.id === PM25_PARAMETER_ID);
      const pm10 = loc.sensors.find((s) => s.parameter.id === PM10_PARAMETER_ID);
      if (!pm25 && !pm10) continue;
      // OpenAQ keeps retired duplicates (e.g. 2018-era CPCB ids); they would only add noise.
      const last = loc.datetimeLast?.utc ? Date.parse(loc.datetimeLast.utc) : 0;
      if (Date.now() - last > DEAD_AFTER_MS) continue;
      out.push({
        station: {
          id: String(loc.id),
          name: loc.name,
          lat: loc.coordinates.latitude,
          lon: loc.coordinates.longitude,
          kind: loc.isMonitor ? 'reference' : 'lowcost',
          provider: loc.provider?.name,
        },
        pm25SensorId: pm25?.id,
        pm10SensorId: pm10?.id,
      });
    }
    if (results.length < PAGE) return out;
  }
}

/**
 * Latest value of one parameter for the given sensors, by sensor id. OpenAQ's
 * per-parameter "latest" endpoint ignores country filters, so we page through
 * the whole world (~22 pages for PM2.5, ~14 for PM10) and keep India's
 * sensors: far fewer calls than one per station.
 */
async function latestFor(parameterId: number, sensorIds: Set<number>, apiKey: string): Promise<Map<number, OpenAQLatest>> {
  const headers = { 'X-API-Key': apiKey };
  const out = new Map<number, OpenAQLatest>();
  for (let page = 1; ; page++) {
    const { results } = await getJson<{ results: OpenAQLatest[] }>(
      `${OPENAQ}/parameters/${parameterId}/latest?limit=${PAGE}&page=${page}`,
      headers,
    );
    for (const r of results) {
      // CPCB feeds occasionally carry zero/negative or absurd sentinel values.
      if (sensorIds.has(r.sensorsId) && r.value > 0 && r.value < 1000) out.set(r.sensorsId, r);
    }
    if (results.length < PAGE) return out;
  }
}

/**
 * Latest PM2.5 and PM10 for the given stations, one reading per station at
 * the newer of the two timestamps. The other pollutant joins it only if it
 * was measured within an hour; an older value would pass as current.
 */
export async function indiaLatest(stations: LocatedStation[], apiKey: string): Promise<Reading[]> {
  const ids = (k: 'pm25SensorId' | 'pm10SensorId') =>
    new Set(stations.map((s) => s[k]).filter((id): id is number => id !== undefined));
  // One after the other: OpenAQ allows 60 calls a minute.
  const pm25 = await latestFor(PM25_PARAMETER_ID, ids('pm25SensorId'), apiKey);
  const pm10 = await latestFor(PM10_PARAMETER_ID, ids('pm10SensorId'), apiKey);
  const readings: Reading[] = [];
  for (const s of stations) {
    const a = s.pm25SensorId === undefined ? undefined : pm25.get(s.pm25SensorId);
    const b = s.pm10SensorId === undefined ? undefined : pm10.get(s.pm10SensorId);
    if (!a && !b) continue;
    const ta = a ? Date.parse(a.datetime.utc) : -Infinity;
    const tb = b ? Date.parse(b.datetime.utc) : -Infinity;
    const t = Math.max(ta, tb);
    readings.push({
      stationId: s.station.id,
      ...(a && t - ta <= PAIR_WITHIN_MS ? { pm25: a.value } : {}),
      ...(b && t - tb <= PAIR_WITHIN_MS ? { pm10: b.value } : {}),
      observedAt: new Date(t).toISOString().replace('.000Z', 'Z'),
    });
  }
  return readings;
}

/** Forecasts at the centre of each grid cell, several locations per request. */
export async function cellForecasts(cellIds: string[]): Promise<Record<string, CompactForecast>> {
  const out: Record<string, CompactForecast> = {};
  for (let i = 0; i < cellIds.length; i += FORECAST_CHUNK) {
    const chunk = cellIds.slice(i, i + FORECAST_CHUNK);
    const centres = chunk.map(cellCentre);
    const url =
      `${OPEN_METEO}?latitude=${centres.map((c) => c.lat).join(',')}&longitude=${centres.map((c) => c.lon).join(',')}` +
      `&hourly=pm2_5,pm10&timezone=Asia%2FKolkata&past_days=1&forecast_days=2&timeformat=unixtime`;
    type Loc = { hourly: { time: number[]; pm2_5: (number | null)[]; pm10: (number | null)[] } };
    const d = await getJson<Loc | Loc[]>(url);
    const locs = Array.isArray(d) ? d : [d];
    chunk.forEach((id, j) => {
      const h = locs[j].hourly;
      const r = (vs: (number | null)[]) => vs.map((v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : null));
      out[id] = { start: h.time[0], pm25: r(h.pm2_5), pm10: r(h.pm10) };
    });
  }
  return out;
}

export function expandForecast(f: CompactForecast | undefined): ForecastPoint[] {
  if (!f) return [];
  const out: ForecastPoint[] = [];
  for (let k = 0; k < Math.max(f.pm25.length, f.pm10?.length ?? 0); k++) {
    const pm25 = f.pm25[k] ?? undefined;
    const pm10 = f.pm10?.[k] ?? undefined;
    if (pm25 === undefined && pm10 === undefined) continue;
    out.push({
      time: new Date((f.start + k * 3600) * 1000).toISOString(),
      ...(pm25 === undefined ? {} : { pm25 }),
      ...(pm10 === undefined ? {} : { pm10 }),
    });
  }
  return out;
}

/**
 * Stations and readings every run; forecasts only when `previous` is missing
 * (CAMS itself updates twice a day, so refreshing every few hours is plenty).
 */
export async function takeSnapshot(
  cellIds: string[],
  apiKey: string,
  previous?: Pick<Snapshot, 'forecasts' | 'forecastAt'>,
): Promise<Snapshot> {
  const located = await indiaStations(apiKey);
  const [readings, forecasts] = await Promise.all([
    indiaLatest(located, apiKey),
    previous ? Promise.resolve(previous.forecasts) : cellForecasts(cellIds),
  ]);
  const fetchedAt = new Date().toISOString();
  return {
    fetchedAt,
    forecastAt: previous?.forecastAt ?? fetchedAt,
    stations: located.map((l) => l.station),
    readings,
    forecasts,
  };
}
