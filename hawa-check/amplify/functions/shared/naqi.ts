// CPCB-style AQI from PM2.5 and PM10, ported from HazeBusters' `cpcb_aqi`
// (github.com/ASR222/hazebusters, shared/src/cpcb_aqi/aqi.py).
//
// Each sub-index interpolates linearly between the CPCB breakpoints; the AQI
// is the larger of the available sub-indices. Above the top breakpoint the
// last row's slope continues (PM2.5 380 µg/m³ -> 500), so the AQI isn't capped.
// The official index is a 24-hour average over >= 3 pollutants; we apply it to
// hourly PM and label the result an "hourly NAQI-equivalent" wherever it shows.

export type Category =
  | 'Good'
  | 'Satisfactory'
  | 'Moderate'
  | 'Poor'
  | 'Very Poor'
  | 'Severe';

export type Action = 'Go' | 'Caution' | 'Indoors';

/** (concentration µg/m³, AQI) breakpoints, row by row from the CPCB table. */
const PM25_BREAKPOINTS: [number, number][] = [[0, 0], [30, 50], [60, 100], [90, 200], [120, 300], [250, 400]];
const PM10_BREAKPOINTS: [number, number][] = [[0, 0], [50, 50], [100, 100], [250, 200], [350, 300], [430, 400]];

interface Band {
  category: Category;
  lo: number; // AQI
  hi: number;
  color: string;
}

// The CPCB colour families, lightest to darkest so the scale still reads in
// greyscale and under colour-vision deficiency (as in South Coast AQMD's
// accessible AQI scale). Luminance must fall band by band: see naqi.test.ts.
export const AQI_BANDS: Band[] = [
  { category: 'Good', lo: 0, hi: 50, color: '#cdebc2' },
  { category: 'Satisfactory', lo: 50, hi: 100, color: '#8fcf7f' },
  { category: 'Moderate', lo: 100, hi: 200, color: '#d9b100' },
  { category: 'Poor', lo: 200, hi: 300, color: '#e0701f' },
  { category: 'Very Poor', lo: 300, hi: 400, color: '#bf2f2b' },
  { category: 'Severe', lo: 400, hi: 500, color: '#6a1b6e' },
];

function subIndex(x: number | undefined, bp: [number, number][]): number | undefined {
  if (x === undefined || !(x >= 0)) return undefined;
  for (let i = 1; i < bp.length; i++) {
    const [cLo, iLo] = bp[i - 1];
    const [cHi, iHi] = bp[i];
    if (x <= cHi) return iLo + ((x - cLo) * (iHi - iLo)) / (cHi - cLo);
  }
  const [cLo, iLo] = bp[bp.length - 2];
  const [cHi, iHi] = bp[bp.length - 1];
  return iHi + ((x - cHi) * (iHi - iLo)) / (cHi - cLo);
}

export const pm25SubIndex = (pm25?: number) => subIndex(pm25, PM25_BREAKPOINTS);
export const pm10SubIndex = (pm10?: number) => subIndex(pm10, PM10_BREAKPOINTS);

/** max of the available PM sub-indices; undefined if both are missing. */
export function aqi(pm25?: number, pm10?: number): number | undefined {
  const subs = [pm25SubIndex(pm25), pm10SubIndex(pm10)].filter((s): s is number => s !== undefined);
  return subs.length ? Math.max(...subs) : undefined;
}

function band(aqi: number): Band {
  return AQI_BANDS.find((b) => aqi <= b.hi) ?? AQI_BANDS[AQI_BANDS.length - 1];
}

export function category(aqi: number): Category {
  return band(aqi).category;
}

export function categoryColor(aqi: number): string {
  return band(aqi).color;
}

/** HazeBusters' three coarse bands (Good/Satisfactory, Moderate/Poor, Very Poor/Severe), used to cross-check sources. */
export function coarseBand(aqi: number): 0 | 1 | 2 {
  return aqi <= 100 ? 0 : aqi <= 300 ? 1 : 2;
}

/** Who is playing, and how hard. Children (teenagers included) and asthmatics are the sensitive group. */
export type Group = 'adults' | 'sensitive';
export type Effort = 'moderate' | 'hard';
export interface Profile {
  group: Group;
  effort: Effort;
}

export const DEFAULT_PROFILE: Profile = { group: 'adults', effort: 'moderate' };

/** Children or hard running breathe far more air (WA DOH: >4x rest at moderate effort, >8x at high). */
export const strict = (p: Profile) => p.group === 'sensitive' || p.effort === 'hard';

/**
 * Safe / Caution / Unsafe for a profile. Poor is Caution for adults at moderate
 * effort, but Unsafe for a strict profile: CPCB's health statement for Poor is
 * "breathing discomfort to most people on prolonged exposure".
 */
export function action(aqi: number, profile: Profile = DEFAULT_PROFILE): Action {
  const c = category(aqi);
  if (c === 'Good' || c === 'Satisfactory') return 'Go';
  if (c === 'Moderate') return 'Caution';
  if (c === 'Poor') return strict(profile) ? 'Indoors' : 'Caution';
  return 'Indoors';
}

/** The action to show: a local order (e.g. GRAP) outranks any estimate. */
export const verdict = (value: number, profile: Profile, suspended: boolean): Action =>
  suspended ? 'Indoors' : action(value, profile);

/** The planning AQI above which a profile should stay in. */
export const stayInAbove = (profile: Profile) => (strict(profile) ? 200 : 300);

/**
 * What to do, adapted from US EPA/CDC, NYC DOHMH and WA DOH school-sport
 * guidance: no agency sets a safe duration, so cut exposure with short
 * sessions, breaks, rotation and walking instead of running.
 */
export function advice(a: Action, profile: Profile): { line: string; notes: string[] } {
  const line = {
    Go: 'A full session outdoors is fine.',
    Caution:
      'Under 1 h (a PE class): fine. Longer practice: add breaks, rotate players, keep hard running to ~1 h, walk instead of run.',
    Indoors: 'Move indoors or reschedule.',
  }[a];
  if (a === 'Go') return { line, notes: [] };
  const notes = ['Stop anyone with watery eyes, a scratchy throat or trouble breathing.'];
  if (profile.group === 'sensitive') notes.push('Students with asthma: follow your action plan and keep the reliever inhaler at hand.');
  return { line, notes };
}
