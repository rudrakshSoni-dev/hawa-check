// Kept apart from geo.ts so the browser can check a point without pulling in
// the sports complex dataset.

export const INDIA_BBOX = { south: 6, north: 37.5, west: 68, east: 97.5 };

export function inIndia(lat: number, lon: number): boolean {
  const b = INDIA_BBOX;
  return lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;
}
