// Air at a place, and the best place and time for outdoor activity.
//
// The value follows HazeBusters' geolocation rule (github.com/ASR222/hazebusters,
// backend/src/air/combine.py):
// - Measured: the nearest station within 25 km that reported less than 3 h
//   ago gives the current value.
// - Every other hour, at every ground, is the CAMS forecast with PM scaled
//   x1.25, because CAMS ran ~0.8x ground stations (median 0.78 Delhi, 0.79
//   Hyderabad, 0.81 Patna, daily PM2.5, 2023-24).
// - Where we depart from HazeBusters (which keeps the raw forecast after a
//   measured hour): one baseline for every ground, so a station nearby cannot
//   make a ground look cleaner just by being there; instead a fresh station
//   carries how far off the forecast was into the hours ahead, fading with
//   time, and keeps its ground's range narrow while it does.
// - AQI: CPCB-style, the larger of the PM2.5 and PM10 sub-indices.
// - Confidence: High when the nearest station is within 25 km and falls in the
//   same coarse band as the forecast; Medium when only one of those holds; Low
//   when neither does, or no station has reported recently.
//
// On top of that we keep a plausible range for every hour (log-space spread
// from the station's distance and age, or the forecast's own spread), and
// options are ranked on the pessimistic end (P80, P90 at Low confidence) so a
// shaky number cannot win on luck. The spreads are engineering priors.

import { Action, Category, action, aqi, category, coarseBand } from './naqi';

export interface Ground {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export interface Station {
  id: string;
  name: string;
  lat: number;
  lon: number;
  kind: 'reference' | 'lowcost';
  provider?: string;
}

export interface Reading {
  stationId: string;
  pm25?: number;
  pm10?: number;
  observedAt: string; // ISO 8601, station's own timestamp
}

export interface ForecastPoint {
  time: string; // ISO 8601 start of hour, UTC
  pm25?: number;
  pm10?: number;
}

export const PARAMS = {
  maxStationKm: 25, // a station further away never gives the value
  maxStationAgeH: 3, // nor one whose last report is this old
  camsCorrection: 1.25, // CAMS PM scale, for every hour a station doesn't set
  stationMemoryH: 8, // a station's departure from the forecast fades with this e-folding time
  maxDeparture: 3, // and is capped at this factor either way
  maxAgeH: 6, // older readings are shown but not used, not even to cross-check
  crossCheckKm: 100, // how far to look for a station to cross-check the forecast
  sigmaModel: 0.5, // log-space spread of the forecast
  sigmaLowcost: 0.2, // extra spread for a low-cost sensor's reading
  windowH: 2,
  practiceStartHourIST: 6, // earliest window start (IST)
  practiceEndHourIST: 18, // latest window end
  tieOverlap: 0.5,
  tieMargin: 0.1, // rival's pessimistic value within 10% of the best
};

export type Freshness = 'Live' | 'Recent' | 'Stale' | 'Old';
export type Level = 'High' | 'Medium' | 'Low';
export type Source = 'measured' | 'modelled';

const HOUR = 3600_000;
const Z80 = 0.8416;
const Z90 = 1.2816;
const IST_OFFSET_MS = 5.5 * HOUR;

export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(bLat - aLat);
  const dLon = r(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function freshness(ageH: number): Freshness {
  if (ageH <= 1) return 'Live';
  if (ageH <= 3) return 'Recent';
  if (ageH <= 6) return 'Stale';
  return 'Old';
}

/** Log-space uncertainty from how far the station is from the place. */
const sigmaDist = (km: number) => Math.min(0.5, 0.1 + 0.045 * km);
/** Log-space uncertainty from how old the station's report is. */
const sigmaAge = (h: number) => Math.min(0.4, 0.05 * h);
/** Extra uncertainty for hours further ahead of now. */
const sigmaLead = (h: number) => Math.min(0.25, 0.02 * Math.max(0, h));

function forecastAt(forecast: ForecastPoint[], t: number): ForecastPoint | undefined {
  let best: ForecastPoint | undefined;
  let bestGap = Infinity;
  for (const f of forecast) {
    const gap = Math.abs(Date.parse(f.time) - t);
    if (gap < bestGap) {
      bestGap = gap;
      best = f;
    }
  }
  return best && bestGap <= 1.5 * HOUR ? best : undefined;
}

const scaled = (x: number | undefined, k: number) => (x === undefined ? undefined : x * k);

/**
 * How far off the corrected forecast was when the station reported, as a log ratio for each
 * pollutant (capped). A pollutant the station doesn't report borrows the other's; none, no change.
 */
function departure(ev: Evidence, f: ForecastPoint | undefined, scale: number, p = PARAMS): { pm25: number; pm10: number } {
  const lim = Math.log(p.maxDeparture);
  const ratio = (obs?: number, fc?: number) =>
    obs !== undefined && fc !== undefined && obs > 0 && fc > 0 ? Math.max(-lim, Math.min(lim, Math.log(obs / (fc * scale)))) : undefined;
  const a = ratio(ev.pm25, f?.pm25);
  const b = ratio(ev.pm10, f?.pm10);
  return { pm25: a ?? b ?? 0, pm10: b ?? a ?? 0 };
}

export interface Evidence {
  stationId: string;
  name: string;
  kind: Station['kind'];
  distanceKm: number;
  ageH: number;
  freshness: Freshness;
  pm25?: number;
  pm10?: number;
  aqi: number;
  observedAt: string;
  used: boolean; // this reading is the current value
  reason?: string; // why it isn't
}

export interface Confidence {
  level: Level;
  reason: string;
}

export interface HourEstimate {
  time: string;
  model?: number; // raw CAMS, as AQI
  pm25?: number; // estimate, µg/m³
  pm10?: number;
  measured: boolean; // the station's reading, not the forecast
  est: number; // AQI
  p20: number;
  p80: number;
  p90: number;
  category: Category;
}

export interface GroundEstimate {
  ground: Ground;
  source: Source;
  scale: number; // applied to CAMS PM for the hours a station doesn't set
  sigma: number; // log-space spread of the current value
  evidence: Evidence[];
  confidence: Confidence;
  provenance: string;
  hours: HourEstimate[];
}

function fmtAge(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`;
  return `${h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h)} h ago`;
}

function fmtKm(km: number): string {
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function estimateGround(
  ground: Ground,
  stations: Station[],
  readings: Reading[],
  forecast: ForecastPoint[],
  now: Date,
  p = PARAMS,
): GroundEstimate {
  const nowMs = now.getTime();
  const byId = new Map(stations.map((s) => [s.id, s]));
  const latest = new Map<string, Reading>();
  for (const r of readings) {
    const prev = latest.get(r.stationId);
    if (!prev || r.observedAt > prev.observedAt) latest.set(r.stationId, r);
  }

  const all: Evidence[] = [];
  for (const r of latest.values()) {
    const s = byId.get(r.stationId);
    const value = aqi(r.pm25, r.pm10);
    if (!s || value === undefined) continue;
    const distanceKm = haversineKm(ground.lat, ground.lon, s.lat, s.lon);
    if (distanceKm > p.crossCheckKm) continue;
    const ageH = Math.max(0, (nowMs - Date.parse(r.observedAt)) / HOUR);
    const ev: Evidence = {
      stationId: s.id,
      name: s.name,
      kind: s.kind,
      distanceKm,
      ageH,
      freshness: freshness(ageH),
      pm25: r.pm25,
      pm10: r.pm10,
      aqi: round1(value),
      observedAt: r.observedAt,
      used: false,
    };
    if (ageH > p.maxAgeH) ev.reason = `older than ${p.maxAgeH} h`;
    else if (distanceKm > p.maxStationKm) ev.reason = `more than ${p.maxStationKm} km away`;
    else if (ageH >= p.maxStationAgeH) ev.reason = `older than ${p.maxStationAgeH} h`;
    all.push(ev);
  }
  all.sort((a, b) => a.distanceKm - b.distanceKm);

  // The value: the nearest station close and fresh enough. The cross-check:
  // that station, else the nearest one that reported recently at any distance.
  const station = all.find((e) => !e.reason);
  const check = station ?? all.find((e) => e.ageH <= p.maxAgeH);
  if (station) {
    station.used = true;
    for (const e of all) if (!e.reason && !e.used) e.reason = 'a nearer station is used';
  }
  const source: Source = station ? 'measured' : 'modelled';
  const scale = p.camsCorrection;

  const camsAt = (t: number) => {
    const f = forecastAt(forecast, t);
    return f && aqi(scaled(f.pm25, scale), scaled(f.pm10, scale));
  };
  const confidence = rateConfidence(check, check && camsAt(Date.parse(check.observedAt)), p);

  const nearest = all[0];
  let provenance: string;
  if (station) {
    provenance = `${station.kind === 'reference' ? 'Station' : 'Low-cost sensor'} ${station.name}, ${fmtKm(station.distanceKm)} away, ${fmtAge(station.ageH)}`;
  } else {
    const why = !nearest
      ? `no station reporting within ${p.crossCheckKm} km`
      : nearest.distanceKm > p.maxStationKm
        ? `no station within ${p.maxStationKm} km; the nearest, ${nearest.name}, is ${fmtKm(nearest.distanceKm)} away`
        : `the nearest station, ${nearest.name} (${fmtKm(nearest.distanceKm)}), last reported ${fmtAge(nearest.ageH)}`;
    provenance = `Forecast only (CAMS ×${p.camsCorrection}): ${why}`;
  }

  // Show the stations that could give the value, or failing that the cross-check.
  const evidence = all.filter((e) => e.distanceKm <= p.maxStationKm);
  if (!evidence.length && check) evidence.push(check);

  /** The station's spread, `lead` hours after its report. */
  const stationSigmaAt = (lead: number) =>
    Math.sqrt(
      sigmaDist(station!.distanceKm) ** 2 + sigmaAge(station!.ageH + lead) ** 2 + (station!.kind === 'lowcost' ? p.sigmaLowcost ** 2 : 0),
    );
  const stationSigma = station && stationSigmaAt(0);
  const off = station && departure(station, forecastAt(forecast, Date.parse(station.observedAt)), scale, p);

  const hours: HourEstimate[] = [];
  for (const f of forecast) {
    const t = Date.parse(f.time);
    if (t < nowMs - HOUR) continue;
    const measured = !!station && t <= nowMs && nowMs < t + HOUR;
    // how much the station still counts at this hour: 1 when it reported, fading to 0
    const lead = station ? Math.max(0, (t - Date.parse(station.observedAt)) / HOUR) : 0;
    const w = off ? Math.exp(-lead / p.stationMemoryH) : 0;
    const pm25 = measured ? station!.pm25 : scaled(f.pm25, scale * Math.exp(w * (off?.pm25 ?? 0)));
    const pm10 = measured ? station!.pm10 : scaled(f.pm10, scale * Math.exp(w * (off?.pm10 ?? 0)));
    const est = aqi(pm25, pm10);
    if (est === undefined) continue;
    // the spread blends from the station's toward the forecast's as the station's weight fades
    const model2 = p.sigmaModel ** 2 + sigmaLead((t - nowMs) / HOUR) ** 2;
    const s = measured ? stationSigma! : station ? Math.sqrt(w * stationSigmaAt(lead) ** 2 + (1 - w) * model2) : Math.sqrt(model2);
    const at = (z: number) => aqi(scaled(pm25, Math.exp(z * s)), scaled(pm10, Math.exp(z * s)))!;
    const model = aqi(f.pm25, f.pm10);
    hours.push({
      time: f.time,
      model: model === undefined ? undefined : round1(model),
      pm25: pm25 === undefined ? undefined : round1(pm25),
      pm10: pm10 === undefined ? undefined : round1(pm10),
      measured,
      est: round1(est),
      p20: round1(at(-Z80)),
      p80: round1(at(Z80)),
      p90: round1(at(Z90)),
      category: category(est),
    });
  }

  return { ground, source, scale, sigma: stationSigma ?? p.sigmaModel, evidence, confidence, provenance, hours };
}

/** HazeBusters' rule: is the nearest station close, and does it fall in the forecast's coarse band? */
function rateConfidence(check: Evidence | undefined, cams: number | undefined, p = PARAMS): Confidence {
  if (!check) return { level: 'Low', reason: 'No recent station nearby; CAMS forecast only (~45 km grid)' };
  if (cams === undefined) return { level: 'Low', reason: 'No forecast to cross-check the station against' };
  const near = check.distanceKm <= p.maxStationKm;
  const agree = coarseBand(check.aqi) === coarseBand(cams);
  const where = `station ${check.name} is ${fmtKm(check.distanceKm)} away`;
  if (near && agree) return { level: 'High', reason: `Station and forecast agree on the band; ${where}` };
  if (near) return { level: 'Medium', reason: `Station and forecast disagree on the band; ${where}` };
  if (agree) return { level: 'Medium', reason: `Station and forecast agree on the band, but the ${where}` };
  return { level: 'Low', reason: `Station and forecast disagree on the band, and the ${where}` };
}

const LEVEL_RANK: Record<Level, number> = { High: 0, Medium: 1, Low: 2 };

export interface WindowOption {
  groundId: string;
  start: string;
  end: string;
  est: number; // AQI
  p20: number;
  p80: number;
  decisionValue: number; // P80, or P90 when confidence is Low
  likely: Category; // category of the central estimate
  category: Category; // category of the decision value
  action: Action;
}

export interface Recommendation {
  generatedAt: string;
  suspended: boolean;
  best: WindowOption | null;
  bestGround: Ground | null;
  tooCloseToCall: boolean;
  tiedWith: string[];
  headline: string;
  windows: WindowOption[]; // best ground per window, by start time
  grounds: (GroundEstimate & { options: WindowOption[] })[];
}

function istHour(t: number): number {
  return new Date(t + IST_OFFSET_MS).getUTCHours();
}

export function fmtIST(iso: string): string {
  const d = new Date(Date.parse(iso) + IST_OFFSET_MS);
  const h = d.getUTCHours();
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1} ${suffix}`;
}

type Ranged = Pick<HourEstimate, 'est' | 'p20' | 'p80' | 'p90'>;

const meanOf = (hours: Ranged[], k: keyof Ranged) => hours.reduce((acc, h) => acc + h[k], 0) / hours.length;

/** The value we act on: P80, or P90 when confidence is Low (round toward the worse outcome). */
const decide = (hours: Ranged[], level: Level) => meanOf(hours, level === 'Low' ? 'p90' : 'p80');

function windowsFor(g: GroundEstimate, nowMs: number, p = PARAMS): WindowOption[] {
  const out: WindowOption[] = [];
  // Plan for today's practice hours, or tomorrow's once today's are over.
  const istDay = (t: number) => Math.floor((t + IST_OFFSET_MS) / (24 * HOUR));
  const day = istHour(nowMs) + p.windowH <= p.practiceEndHourIST ? istDay(nowMs) : istDay(nowMs) + 1;
  const hours = g.hours.filter((h) => {
    const t = Date.parse(h.time);
    return t >= nowMs - HOUR && istDay(t) === day;
  });
  for (let i = 0; i + p.windowH <= hours.length; i++) {
    const slice = hours.slice(i, i + p.windowH);
    const startMs = Date.parse(slice[0].time);
    const endMs = Date.parse(slice[slice.length - 1].time) + HOUR;
    if (endMs - startMs !== p.windowH * HOUR) continue;
    const startH = istHour(startMs);
    if (startH < p.practiceStartHourIST || startH + p.windowH > p.practiceEndHourIST) continue;
    const est = meanOf(slice, 'est');
    const decisionValue = decide(slice, g.confidence.level);
    out.push({
      groundId: g.ground.id,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      est: round1(est),
      p20: round1(meanOf(slice, 'p20')),
      p80: round1(meanOf(slice, 'p80')),
      decisionValue: round1(decisionValue),
      likely: category(est),
      category: category(decisionValue),
      action: action(decisionValue),
    });
  }
  return out;
}

export interface NowStatus {
  est: number; // AQI
  p20: number;
  p80: number;
  value: number; // decision value, as for windows
  category: Category;
  action: Action;
}

/** Is it OK to play right now? The current and next hour, judged like a window. */
export function nowStatus(g: GroundEstimate, now: Date): NowStatus | null {
  const nowMs = now.getTime();
  const slice = g.hours.filter((h) => Date.parse(h.time) + HOUR > nowMs).slice(0, 2);
  if (!slice.length) return null;
  const value = decide(slice, g.confidence.level);
  return {
    est: round1(meanOf(slice, 'est')),
    p20: round1(meanOf(slice, 'p20')),
    p80: round1(meanOf(slice, 'p80')),
    value: round1(value),
    category: category(value),
    action: action(value),
  };
}

/** Overlap of two ranges as a fraction of the narrower one. */
export function overlapFraction(a: [number, number], b: [number, number]): number {
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  const narrow = Math.min(a[1] - a[0], b[1] - b[0]);
  if (hi <= lo) return 0;
  return narrow > 0 ? (hi - lo) / narrow : 1;
}

export function recommend(
  estimates: GroundEstimate[],
  now: Date,
  opts: { suspended?: boolean } = {},
  p = PARAMS,
): Recommendation {
  const nowMs = now.getTime();
  const grounds = estimates.map((g) => ({ ...g, options: windowsFor(g, nowMs, p) }));
  const all = grounds.flatMap((g) => g.options);
  const byGround = new Map(grounds.map((g) => [g.ground.id, g]));

  // Best ground for each window start.
  const starts = [...new Set(all.map((o) => o.start))].sort();
  const windows = starts.map(
    (s) => all.filter((o) => o.start === s).sort((a, b) => a.decisionValue - b.decisionValue)[0],
  );

  const ranked = [...all].sort((a, b) => a.decisionValue - b.decisionValue);
  let best = ranked[0] ?? null;
  let tooCloseToCall = false;
  let tiedWith: string[] = [];

  if (best) {
    // Same window, other grounds: is the difference real? A rival ties when the
    // ranges mostly overlap AND either its pessimistic value is close, or its
    // central estimate is (so the gap is only how well we know each ground's air).
    const rivals = all.filter((o) => o.start === best!.start && o.groundId !== best!.groundId);
    const tied = rivals.filter(
      (o) =>
        (o.decisionValue <= best!.decisionValue * (1 + p.tieMargin) || o.est <= best!.est * (1 + p.tieMargin)) &&
        overlapFraction([best!.p20, best!.p80], [o.p20, o.p80]) > p.tieOverlap,
    );
    if (tied.length) {
      tooCloseToCall = true;
      // Break the tie on data quality, not on the point estimate.
      const contenders = [best, ...tied].sort(
        (a, b) =>
          LEVEL_RANK[byGround.get(a.groundId)!.confidence.level] - LEVEL_RANK[byGround.get(b.groundId)!.confidence.level] ||
          byGround.get(a.groundId)!.sigma - byGround.get(b.groundId)!.sigma,
      );
      best = contenders[0];
      tiedWith = contenders.slice(1).map((o) => o.groundId);
    }
  }

  const suspended = !!opts.suspended;
  const bestGround = best ? byGround.get(best.groundId)!.ground : null;
  let headline: string;
  if (suspended) headline = 'Outdoor activity restricted by local order: stay indoors';
  else if (!best) headline = 'No outdoor window in the next 24 hours';
  else {
    const g = byGround.get(best.groundId)!;
    headline =
      `Best: ${fmtIST(best.start)}–${fmtIST(best.end)} at ${g.ground.name}` +
      (tooCloseToCall
        ? ` (too close to call with ${tiedWith.length > 2 ? `${tiedWith.length} others` : tiedWith.map((id) => byGround.get(id)!.ground.name).join(', ')}; picked on fresher data)`
        : '');
  }
  if (suspended && best) best = { ...best, action: 'Indoors' };

  return {
    generatedAt: now.toISOString(),
    suspended,
    best,
    bestGround,
    tooCloseToCall,
    tiedWith,
    headline,
    windows,
    grounds,
  };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
