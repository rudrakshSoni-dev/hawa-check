// One-off: pull India's named sports complexes (stadiums and sports centres)
// from OpenStreetMap via Overpass and write data/complexes.json. The result
// is committed, so the app never depends on Overpass at runtime.
//   npx tsx scripts/build-complexes.mts [cached-overpass.json]
// Data © OpenStreetMap contributors, ODbL.
import { readFileSync, writeFileSync } from 'node:fs';

const QUERY =
  '[out:json][timeout:170];area["ISO3166-1"="IN"][admin_level=2]->.in;' +
  '(nwr["leisure"="stadium"](area.in);nwr["leisure"="sports_centre"](area.in););out center tags qt;';

interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
}

async function fetchOverpass(): Promise<{ elements: OsmElement[] }> {
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(QUERY)}`;
  for (let attempt = 0, wait = 10; ; attempt++, wait *= 2) {
    const res = await fetch(url, { headers: { 'user-agent': 'hawa-check/0.1 (hackathon)' } });
    if (res.ok) return res.json();
    // Overpass answers 429/502/504 when its queue is full; back off and retry.
    if (attempt >= 5) throw new Error(`Overpass ${res.status}`);
    console.warn(`Overpass ${res.status}, retrying in ${wait} s`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}

const cached = process.argv[2];
const { elements } = cached ? JSON.parse(readFileSync(cached, 'utf8')) : await fetchOverpass();

const complexes = elements
  .filter((e: OsmElement) => e.tags.name)
  .map((e: OsmElement) => {
    const lat = e.lat ?? e.center!.lat;
    const lon = e.lon ?? e.center!.lon;
    return {
      id: `${e.type[0]}${e.id}`,
      name: e.tags['name:en'] ?? e.tags.name,
      kind: e.tags.leisure as 'stadium' | 'sports_centre',
      ...(e.tags.sport ? { sport: e.tags.sport.split(';')[0] } : {}),
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
    };
  })
  .sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id));

writeFileSync('data/complexes.json', JSON.stringify(complexes));
console.log(`wrote ${complexes.length} complexes to data/complexes.json`);
