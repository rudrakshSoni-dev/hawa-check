import { describe, expect, it } from 'vitest';
import { COMPLEXES, cellId, complexCells } from './geo';
import { aqi } from './naqi';
import { buildMapResponse, buildNearResponse } from './response';
import { estimateGround, haversineKm, nowStatus, type Station } from './score';
import { expandForecast, type CompactForecast, type Snapshot } from './sources';
import { decodeSnapshot, encodeSnapshot } from './store';

// 21:00 IST, a smoggy night.
const NOW = new Date('2026-12-19T15:30:00Z');
const START = Date.parse('2026-12-18T18:30:00Z') / 1000; // 00:00 IST the day before

// Same winter diurnal shape for every cell: high at night, dip mid-afternoon.
const series: CompactForecast = {
  start: START,
  pm25: Array.from({ length: 72 }, (_, i) => 150 - 70 * Math.exp(-(((i % 24) - 15) ** 2) / 8)),
};

// One fresh reference station right next to a real complex in Chennai.
const target = COMPLEXES.find((c) => haversineKm(c.lat, c.lon, 13.08, 80.27) < 10)!;
const station: Station = { id: 's1', name: 'Next door', lat: target.lat + 0.002, lon: target.lon, kind: 'reference' };

const snap: Snapshot = {
  fetchedAt: NOW.toISOString(),
  forecastAt: NOW.toISOString(),
  stations: [station],
  readings: [{ stationId: 's1', pm25: 140, observedAt: new Date(NOW.getTime() - 20 * 60_000).toISOString() }],
  forecasts: Object.fromEntries(complexCells().map((id) => [id, series])),
};

describe('buildMapResponse', () => {
  const map = buildMapResponse(snap, NOW, { mode: 'live' });

  it('scores every complex', () => {
    expect(map.complexes).toHaveLength(COMPLEXES.length);
    expect(map.complexes.every((c) => c.now)).toBe(true);
  });

  it('trusts a complex next to a fresh station and not one with no station', () => {
    expect(map.complexes.find((c) => c.id === target.id)!.level).toBe('High');
    const remote = COMPLEXES.find((c) => haversineKm(c.lat, c.lon, station.lat, station.lon) > 100)!;
    expect(map.complexes.find((c) => c.id === remote.id)!.level).toBe('Low');
  });

  it('marks everything Indoors when activity is restricted', () => {
    const restricted = buildMapResponse(snap, NOW, { mode: 'live', suspended: true });
    expect(restricted.complexes.every((c) => c.now?.action === 'Indoors')).toBe(true);
  });
});

describe('buildNearResponse', () => {
  it('ranks nearby complexes and explains the point itself', () => {
    const r = buildNearResponse(snap, target.lat, target.lon, NOW, { mode: 'live' });
    expect(r.grounds.length).toBeGreaterThan(0);
    expect(r.complexes[0].id).toBe(target.id);
    expect(r.here.provenance).toMatch(/Next door/);
    expect(r.here.now).not.toBeNull();
    expect(r.stations.map((s) => s.id)).toContain('s1');
  });

  it('falls back to the forecast, with Low confidence, far from any station', () => {
    const r = buildNearResponse(snap, 23.9, 84.6, NOW, { mode: 'live' }); // rural Jharkhand
    expect(r.here.confidence.level).toBe('Low');
    expect(r.here.provenance).toMatch(/^Forecast only/);
    expect(r.here.hours.length).toBeGreaterThan(0); // nearest cell's forecast stands in
    expect(r.grounds.length).toBeGreaterThan(0); // fallback radius finds a complex
  });

  it('prefers a forecast fetched for the point when its cell is not stored', () => {
    const lat = 33.2;
    const lon = 96.9;
    expect(snap.forecasts[cellId(lat, lon)]).toBeUndefined();
    const own = expandForecast({ start: START, pm25: Array(72).fill(10) });
    const r = buildNearResponse(snap, lat, lon, NOW, { mode: 'live' }, own);
    expect(r.here.hours[0].model).toBeCloseTo(aqi(10)!, 1);
    expect(r.here.hours[0].pm25).toBe(12.5); // no station: CAMS x1.25
  });
});

describe('nowStatus', () => {
  it('decides on P90 when confidence is Low', () => {
    const g = estimateGround({ id: 'x', name: 'X', lat: 23.9, lon: 84.6 }, [], [], expandForecast(series), NOW);
    const s = nowStatus(g, NOW)!;
    expect(g.confidence.level).toBe('Low');
    expect(s.value).toBeGreaterThan(s.p80);
  });
});

describe('PM10', () => {
  it('expands PM10 alongside PM2.5 and keeps hours that have either', () => {
    const pts = expandForecast({ start: START, pm25: [10, null, null], pm10: [40, 50, null] });
    expect(pts).toEqual([
      { time: new Date(START * 1000).toISOString(), pm25: 10, pm10: 40 },
      { time: new Date((START + 3600) * 1000).toISOString(), pm10: 50 },
    ]);
  });

  it('decides on PM10 when it is the worse pollutant', () => {
    const dusty: Snapshot = {
      ...snap,
      readings: [{ stationId: 's1', pm25: 20, pm10: 300, observedAt: new Date(NOW.getTime() - 20 * 60_000).toISOString() }],
    };
    const r = buildNearResponse(dusty, target.lat, target.lon, NOW, { mode: 'live' });
    expect(r.here.hours.find((h) => h.measured)!.est).toBe(250);
    expect(r.stations.find((s) => s.id === 's1')).toMatchObject({ pm10: 300, aqi: 250 });
  });
});

describe('storage', () => {
  it('round-trips compact forecasts and the gzipped snapshot', () => {
    const pts = expandForecast(series);
    expect(pts).toHaveLength(72);
    expect(pts[1].time).toBe(new Date((START + 3600) * 1000).toISOString());
    expect(decodeSnapshot(encodeSnapshot(snap))).toEqual(snap);
  });
});
