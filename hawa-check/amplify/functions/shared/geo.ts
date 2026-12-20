// Where things are: India's sports complexes (OpenStreetMap), the forecast
// grid, and a bucketed index so each place only looks at nearby stations.

import complexesData from '../../../data/complexes.json';
import { haversineKm, type Reading, type Station } from './score';

export interface Complex {
  id: string; // OSM element, e.g. "w123456"
  name: string;
  kind: 'stadium' | 'sports_centre';
  sport?: string;
  lat: number;
  lon: number;
}

export const COMPLEXES = complexesData as Complex[];

export { INDIA_BBOX, inIndia } from './india';

// CAMS global runs at ~0.4°, so a 0.5° cell is about one forecast pixel.
const CELL_DEG = 0.5;

export function cellId(lat: number, lon: number): string {
  const c = (x: number) => (Math.floor(x / CELL_DEG) * CELL_DEG + CELL_DEG / 2).toFixed(2);
  return `${c(lat)},${c(lon)}`;
}

export function cellCentre(id: string): { lat: number; lon: number } {
  const [lat, lon] = id.split(',').map(Number);
  return { lat, lon };
}

export function complexCells(complexes: Complex[] = COMPLEXES): string[] {
  return [...new Set(complexes.map((c) => cellId(c.lat, c.lon)))].sort();
}

export function nearestComplexes(
  lat: number,
  lon: number,
  radiusKm: number,
  max: number,
  complexes: Complex[] = COMPLEXES,
): (Complex & { distanceKm: number })[] {
  return complexes
    .map((c) => ({ ...c, distanceKm: haversineKm(lat, lon, c.lat, c.lon) }))
    .filter((c) => c.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, max);
}

const BUCKET_DEG = 0.25;
const KM_PER_DEG = 111.2;

/** Stations bucketed on a 0.25° grid; near() checks only the buckets in range. */
export class StationIndex {
  private buckets = new Map<string, Station[]>();
  private readings = new Map<string, Reading[]>();

  constructor(stations: Station[], readings: Reading[]) {
    for (const s of stations) {
      const k = this.key(Math.floor(s.lat / BUCKET_DEG), Math.floor(s.lon / BUCKET_DEG));
      const b = this.buckets.get(k);
      if (b) b.push(s);
      else this.buckets.set(k, [s]);
    }
    for (const r of readings) {
      const list = this.readings.get(r.stationId);
      if (list) list.push(r);
      else this.readings.set(r.stationId, [r]);
    }
  }

  private key(i: number, j: number) {
    return `${i}:${j}`;
  }

  near(lat: number, lon: number, km: number): { stations: Station[]; readings: Reading[] } {
    const dLat = km / KM_PER_DEG;
    const dLon = km / (KM_PER_DEG * Math.cos((lat * Math.PI) / 180));
    const stations: Station[] = [];
    for (let i = Math.floor((lat - dLat) / BUCKET_DEG); i <= Math.floor((lat + dLat) / BUCKET_DEG); i++) {
      for (let j = Math.floor((lon - dLon) / BUCKET_DEG); j <= Math.floor((lon + dLon) / BUCKET_DEG); j++) {
        for (const s of this.buckets.get(this.key(i, j)) ?? []) {
          if (haversineKm(lat, lon, s.lat, s.lon) <= km) stations.push(s);
        }
      }
    }
    return { stations, readings: stations.flatMap((s) => this.readings.get(s.id) ?? []) };
  }
}
