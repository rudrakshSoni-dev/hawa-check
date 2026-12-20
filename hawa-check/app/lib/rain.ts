/**
 * Rain for the chosen spot and the grounds around it, from the Open-Meteo weather forecast
 * (open-meteo.com, CC BY 4.0). Fetched in the browser, one call for every point, and pinned to
 * the air data's own time so a replay shows the rain that was forecast then.
 */

const FORECAST = 'https://api.open-meteo.com/v1/forecast';

/** Chance of rain (%) at or above which we raise an alert. */
export const RAIN_LIKELY = 50;
/** How far ahead the alert looks, in hours. */
export const ALERT_HOURS = 24;

export interface RainHour {
  /** Start of the hour, ISO UTC. */
  time: string;
  /** Chance of at least 0.1 mm in the hour, %. */
  prob: number;
  /** Rain, showers and snow in the hour, mm. */
  mm: number;
  /** WMO weather code. */
  code: number;
}

/** Rain at a chosen spot and at each sports ground around it, by ground id. */
export interface SpotRain {
  here: RainHour[];
  grounds: Map<string, RainHour[]>;
}

interface Point {
  lat: number;
  lon: number;
}

type Loc = { hourly: { time: string[]; precipitation_probability: (number | null)[]; precipitation: (number | null)[]; weather_code: (number | null)[] } };

const hourOf = (iso: string) => `${new Date(iso).toISOString().slice(0, 13)}:00`;

/** Hourly rain at each point for `hours` hours from the hour holding `fromIso`. */
export async function fetchRain(points: Point[], fromIso: string, hours = 36, signal?: AbortSignal): Promise<RainHour[][]> {
  const start = new Date(fromIso);
  const end = new Date(start.getTime() + (hours - 1) * 3_600_000);
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(4)).join(','),
    longitude: points.map((p) => p.lon.toFixed(4)).join(','),
    hourly: 'precipitation_probability,precipitation,weather_code',
    timezone: 'GMT',
    start_hour: hourOf(start.toISOString()),
    end_hour: hourOf(end.toISOString()),
  });
  const res = await fetch(`${FORECAST}?${q}`, { signal });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).reason ?? `HTTP ${res.status}`);
  const body: Loc | Loc[] = await res.json();
  // one point comes back as an object, several as an array
  return (Array.isArray(body) ? body : [body]).map(({ hourly: h }) =>
    h.time.map((t, i) => ({
      time: `${t}:00Z`,
      prob: h.precipitation_probability[i] ?? 0,
      mm: h.precipitation[i] ?? 0,
      code: h.weather_code[i] ?? 0,
    })),
  );
}

const isThunder = (code: number) => code >= 95;
// drizzle, rain, freezing rain, showers and thunderstorms
const isWet = (code: number) => (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;

/** The hours from `startIso` up to (not including) `endIso`. */
export function hoursBetween(hours: RainHour[], startIso: string, endIso: string): RainHour[] {
  const [a, b] = [Date.parse(startIso), Date.parse(endIso)];
  return hours.filter((h) => {
    const t = Date.parse(h.time);
    return t + 3_600_000 > a && t < b;
  });
}

/** The chance of rain at some point across a stretch of hours: the wettest hour's chance. */
export const chanceOver = (hours: RainHour[]) => Math.max(0, ...hours.map((h) => h.prob));

export interface Outlook {
  /** Chance of rain in the hour holding `nowIso`. */
  now: number;
  /** Rain falling, or very likely, right now. */
  rainingNow: boolean;
  /** The wettest hour in the next ALERT_HOURS. */
  peak: RainHour | null;
  /** The first hour likely to be wet, if any. */
  first: RainHour | null;
  thunder: boolean;
  /** Should we raise an alert? */
  alert: boolean;
  /** Total expected rain over the next ALERT_HOURS, mm. */
  totalMm: number;
}

/** Rain falling now or likely within the next few hours: what makes Pawan rainy. */
export function wetSoon(hours: RainHour[], nowIso: string, within = 3): boolean {
  const o = outlook(hours, nowIso);
  const soon = hoursBetween(hours, nowIso, new Date(Date.parse(nowIso) + within * 3_600_000).toISOString());
  return o.rainingNow || chanceOver(soon) >= RAIN_LIKELY;
}

export function outlook(hours: RainHour[], nowIso: string): Outlook {
  const now = Date.parse(nowIso);
  const ahead = hoursBetween(hours, nowIso, new Date(now + ALERT_HOURS * 3_600_000).toISOString());
  const current = ahead[0];
  const likely = (h: RainHour) => h.prob >= RAIN_LIKELY || (isWet(h.code) && h.mm >= 0.5);
  const peak = ahead.reduce<RainHour | null>((best, h) => (!best || h.prob > best.prob ? h : best), null);
  const first = ahead.find(likely) ?? null;
  const thunder = ahead.some((h) => isThunder(h.code) && h.prob >= 30);
  return {
    now: current?.prob ?? 0,
    rainingNow: !!current && ((isWet(current.code) && current.mm >= 0.1) || current.prob >= 70),
    peak,
    first,
    thunder,
    alert: !!first || thunder,
    totalMm: ahead.reduce((s, h) => s + h.mm, 0),
  };
}
