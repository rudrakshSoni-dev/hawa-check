import { describe, expect, it } from 'vitest';
import { COMPLEXES, StationIndex, cellCentre, cellId, complexCells, inIndia, nearestComplexes, type Complex } from './geo';
import { haversineKm, type Reading, type Station } from './score';

describe('grid cells', () => {
  it('snaps a point to the centre of its 0.5° cell', () => {
    expect(cellId(28.6286, 77.241)).toBe('28.75,77.25');
    expect(cellCentre(cellId(28.6286, 77.241))).toEqual({ lat: 28.75, lon: 77.25 });
    expect(cellId(28.5, 77.0)).toBe('28.75,77.25');
    expect(cellId(28.49, 76.99)).toBe('28.25,76.75');
  });

  it('covers every complex with a forecast cell', () => {
    const cells = new Set(complexCells());
    expect(COMPLEXES.length).toBeGreaterThan(2000);
    expect(COMPLEXES.every((c) => cells.has(cellId(c.lat, c.lon)))).toBe(true);
  });
});

describe('inIndia', () => {
  it('accepts Indian cities and rejects far-away points', () => {
    expect(inIndia(28.61, 77.21)).toBe(true);
    expect(inIndia(8.52, 76.94)).toBe(true);
    expect(inIndia(51.5, -0.12)).toBe(false);
  });
});

describe('StationIndex', () => {
  // A ring of stations at known distances around Delhi.
  const stations: Station[] = Array.from({ length: 60 }, (_, i) => {
    const angle = (i / 60) * 2 * Math.PI;
    const km = 1 + i; // 1..60 km
    return {
      id: `s${i}`,
      name: `S${i}`,
      lat: 28.6 + (km / 111.2) * Math.cos(angle),
      lon: 77.2 + (km / (111.2 * Math.cos((28.6 * Math.PI) / 180))) * Math.sin(angle),
      kind: 'reference',
    };
  });
  const readings: Reading[] = stations.map((s) => ({ stationId: s.id, pm25: 100, observedAt: '2026-12-19T00:00:00Z' }));

  it('returns exactly what a brute-force distance filter returns', () => {
    const index = new StationIndex(stations, readings);
    for (const km of [5, 25, 40]) {
      const brute = stations.filter((s) => haversineKm(28.6, 77.2, s.lat, s.lon) <= km).map((s) => s.id).sort();
      const got = index.near(28.6, 77.2, km);
      expect(got.stations.map((s) => s.id).sort()).toEqual(brute);
      expect(got.readings.map((r) => r.stationId).sort()).toEqual(brute);
    }
  });
});

describe('nearestComplexes', () => {
  const list: Complex[] = [
    { id: 'a', name: 'A', kind: 'stadium', lat: 28.6, lon: 77.2 },
    { id: 'b', name: 'B', kind: 'stadium', lat: 28.65, lon: 77.2 }, // ~5.6 km
    { id: 'c', name: 'C', kind: 'sports_centre', lat: 29.2, lon: 77.2 }, // ~67 km
  ];

  it('sorts by distance and respects radius and max', () => {
    expect(nearestComplexes(28.6, 77.2, 25, 8, list).map((c) => c.id)).toEqual(['a', 'b']);
    expect(nearestComplexes(28.6, 77.2, 25, 1, list).map((c) => c.id)).toEqual(['a']);
    expect(nearestComplexes(28.6, 77.2, 100, 8, list).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
});
