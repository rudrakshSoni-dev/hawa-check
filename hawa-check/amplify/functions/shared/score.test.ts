import { describe, expect, it } from 'vitest';
import { action, aqi, category, coarseBand } from './naqi';
import {
  ForecastPoint,
  Ground,
  GroundEstimate,
  HourEstimate,
  Reading,
  Station,
  estimateGround,
  freshness,
  haversineKm,
  overlapFraction,
  recommend,
} from './score';

// 09:00 IST on a smog morning.
const NOW = new Date('2026-12-19T03:30:00Z');
const HOUR = 3600_000;

// Hourly forecast on the IST hour with a winter diurnal shape:
// high overnight/morning, dip mid-afternoon, rising again in the evening.
function forecast(scale = 1): ForecastPoint[] {
  const start = Date.parse('2026-12-18T18:30:00Z'); // 00:00 IST
  return Array.from({ length: 48 }, (_, i) => {
    const istHour = i % 24;
    const pm25 = (150 - 70 * Math.exp(-((istHour - 15) ** 2) / 8)) * scale;
    return { time: new Date(start + i * HOUR).toISOString(), pm25 };
  });
}

const near: Ground = { id: 'A', name: 'Ground A', lat: 28.6862, lon: 77.2217 };
const far: Ground = { id: 'C', name: 'Ground C', lat: 28.6862, lon: 77.3037 }; // ~8 km east
const remote: Ground = { id: 'R', name: 'Remote', lat: 29.05, lon: 77.2217 }; // 40 km north of s1, same forecast cell in these tests

const stations: Station[] = [
  { id: 's1', name: 'North Campus', lat: 28.6898, lon: 77.2217, kind: 'reference' }, // 0.4 km from A
  { id: 's2', name: 'Far East', lat: 28.6862, lon: 77.3857, kind: 'reference' }, // 8 km from C
];

const ago = (h: number) => new Date(NOW.getTime() - h * HOUR).toISOString();

describe('naqi', () => {
  it('takes the larger of the CPCB PM2.5 and PM10 sub-indices', () => {
    expect(aqi(30)).toBe(50);
    expect(aqi(90)).toBe(200);
    expect(aqi(undefined, 100)).toBe(100);
    expect(aqi(20, 300)).toBe(250); // PM10 drives it
    expect(aqi(380)).toBeCloseTo(500); // the top row's slope continues
    expect(aqi()).toBeUndefined();
  });

  it('maps the AQI to CPCB categories, actions and coarse bands', () => {
    expect(category(aqi(25)!)).toBe('Good');
    expect(category(aqi(75)!)).toBe('Moderate');
    expect(category(aqi(200)!)).toBe('Very Poor');
    expect(action(aqi(45)!)).toBe('Go');
    expect(action(aqi(110)!)).toBe('Caution');
    expect(action(aqi(130)!)).toBe('Indoors');
    expect([100, 101, 300, 301].map(coarseBand)).toEqual([0, 1, 1, 2]);
  });
});

const nowHour = (g: GroundEstimate) => g.hours.find((h) => Math.abs(Date.parse(h.time) - NOW.getTime()) < HOUR)!;

describe('estimateGround', () => {
  it('uses a fresh station within 25 km for now, then carries its departure into the corrected forecast', () => {
    const readings: Reading[] = [{ stationId: 's1', pm25: 140, observedAt: ago(1 / 3) }];
    const fc = forecast();
    const a = estimateGround(near, stations, readings, fc, NOW);
    expect(haversineKm(near.lat, near.lon, 28.6898, 77.2217)).toBeCloseTo(0.4, 1);
    expect(a.source).toBe('measured');
    expect(a.scale).toBe(1.25);
    expect(nowHour(a)).toMatchObject({ measured: true, pm25: 140, est: Math.round(aqi(140)! * 10) / 10 });
    const corrected = (h: HourEstimate) => fc.find((f) => f.time === h.time)!.pm25! * 1.25;
    const later = a.hours.filter((h) => !h.measured);
    // the station read below the corrected forecast (140 vs ~186), so the next hour sits below it...
    expect(later[0].pm25!).toBeLessThan(corrected(later[0]) * 0.8);
    // ...and a day and a half on, the station no longer counts
    expect(later.at(-1)!.pm25!).toBeCloseTo(corrected(later.at(-1)!), -1);
    expect(a.confidence.level).toBe('High'); // both Very Poor
    expect(a.provenance).toMatch(/North Campus, 0.4 km away, 20 min ago/);
  });

  it('does not make a ground look cleaner just for having a station nearby', () => {
    // A's station next door agrees with the corrected forecast; R's nearest station is 40 km off.
    // Same forecast, same evidence about the air: the same estimate, with A only more certain.
    const fc = forecast();
    const at = (iso: string) => fc.reduce((b, f) => (Math.abs(Date.parse(f.time) - Date.parse(iso)) < Math.abs(Date.parse(b.time) - Date.parse(iso)) ? f : b));
    const readings: Reading[] = [{ stationId: 's1', pm25: at(ago(1 / 3)).pm25! * 1.25, observedAt: ago(1 / 3) }];
    const [a, c] = [near, remote].map((g) => estimateGround(g, stations, readings, fc, NOW));
    expect([a.source, c.source]).toEqual(['measured', 'modelled']);
    // A may still be picked, for being better known, but not as a clear winner
    const rec = recommend([a, c], NOW);
    expect(rec).toMatchObject({ tooCloseToCall: true, best: { groundId: 'A' } });
    for (const h of a.hours.filter((x) => !x.measured)) {
      const twin = c.hours.find((x) => x.time === h.time)!;
      expect(h.est).toBeCloseTo(twin.est, 0);
      expect(h.p80).toBeLessThanOrEqual(twin.p80);
    }
  });

  it('carries a high reading next door into the hours ahead, fading', () => {
    // A's station reads twice the corrected forecast; R has no station within 25 km. A must not win
    // on the forecast alone: its next hours are worse than R's, and the gap closes a day out.
    const fc = forecast();
    const readings: Reading[] = [{ stationId: 's1', pm25: 2 * 1.25 * 149.2, observedAt: ago(1 / 3) }];
    const [a, r] = [near, remote].map((g) => estimateGround(g, stations, readings, fc, NOW));
    const pair = (i: number) => {
      const h = a.hours.filter((x) => !x.measured)[i];
      return [h.pm25!, r.hours.find((x) => x.time === h.time)!.pm25!];
    };
    const [soonA, soonR] = pair(0);
    const [lateA, lateR] = pair(30);
    expect(soonA / soonR).toBeGreaterThan(1.7);
    expect(lateA / lateR).toBeLessThan(1.05);
    const rec = recommend([a, r], NOW);
    expect(rec.best?.groundId !== 'A' || rec.tooCloseToCall).toBe(true);
  });

  it('scales the forecast x1.25 when the only station is stale', () => {
    const readings: Reading[] = [{ stationId: 's2', pm25: 60, observedAt: ago(5) }];
    const c = estimateGround(far, stations, readings, forecast(), NOW);
    expect(c.source).toBe('modelled');
    const h = nowHour(c);
    expect(h.measured).toBe(false);
    expect(h.est).toBeCloseTo(aqi(forecast().find((f) => f.time === h.time)!.pm25! * 1.25)!, 0);
    expect(c.evidence[0]).toMatchObject({ used: false, reason: 'older than 3 h' });
    expect(c.confidence.level).toBe('Medium'); // near, but Satisfactory vs Very Poor
    expect(c.provenance).toMatch(/^Forecast only \(CAMS ×1.25\): the nearest station, Far East \(8.0 km\), last reported 5 h ago/);
  });

  it('takes the nearest fresh station over a nearer stale one', () => {
    const fresh: Station = { id: 's3', name: 'Fresh', lat: 28.7312, lon: 77.2217, kind: 'reference' }; // 5 km
    const readings: Reading[] = [
      { stationId: 's1', pm25: 300, observedAt: ago(4) },
      { stationId: 's3', pm25: 140, observedAt: ago(0.5) },
    ];
    const a = estimateGround(near, [...stations, fresh], readings, forecast(), NOW);
    expect(a.source).toBe('measured');
    expect(a.evidence.map((e) => [e.stationId, e.used])).toEqual([['s1', false], ['s3', true]]);
    expect(nowHour(a).pm25).toBe(140);
  });

  it('cross-checks against a station beyond 25 km: Medium if it agrees, Low if not', () => {
    const remote: Ground = { id: 'R', name: 'Remote', lat: 29.05, lon: 77.2217 }; // 40 km north of s1
    const agree = estimateGround(remote, stations, [{ stationId: 's1', pm25: 180, observedAt: ago(0.5) }], forecast(), NOW);
    const differ = estimateGround(remote, stations, [{ stationId: 's1', pm25: 20, observedAt: ago(0.5) }], forecast(), NOW);
    expect(agree.source).toBe('modelled');
    expect(agree.confidence.level).toBe('Medium');
    expect(differ.confidence.level).toBe('Low');
    expect(agree.provenance).toMatch(/no station within 25 km; the nearest, North Campus, is 40 km away/);
    expect(agree.evidence.map((e) => e.stationId)).toEqual(['s1']);
  });

  it('is Low confidence with no station reporting nearby', () => {
    const g = estimateGround(near, [], [], forecast(), NOW);
    expect(g.confidence.level).toBe('Low');
    expect(g.provenance).toMatch(/no station reporting within 100 km/);
  });

  it('ignores readings older than 6 h but still shows them', () => {
    const readings: Reading[] = [{ stationId: 's2', pm25: 30, observedAt: ago(8) }];
    const c = estimateGround(far, stations, readings, forecast(), NOW);
    expect(c.evidence).toHaveLength(1);
    expect(c.evidence[0].used).toBe(false);
    expect(c.evidence[0].freshness).toBe('Old');
    expect(c.source).toBe('modelled');
    expect(c.provenance).toMatch(/^Forecast only/);
    expect(c.confidence.level).toBe('Low');
  });

  it('lets a station\'s PM10 drive the AQI', () => {
    const readings: Reading[] = [{ stationId: 's1', pm25: 20, pm10: 300, observedAt: ago(0.5) }];
    const h = nowHour(estimateGround(near, stations, readings, forecast(), NOW));
    expect(h.est).toBe(250);
    expect(h.category).toBe('Poor');
  });

  it('gives a fresh station next door a narrower range than the forecast', () => {
    const readings: Reading[] = [{ stationId: 's1', pm25: 140, observedAt: ago(1 / 3) }];
    const a = estimateGround(near, stations, readings, forecast(), NOW);
    const c = estimateGround(far, stations, readings, forecast(), NOW);
    expect(a.sigma).toBeLessThan(c.sigma);
    const width = (h: HourEstimate) => Math.log(h.p80 / h.p20);
    expect(width(nowHour(a))).toBeLessThan(width(nowHour(c)));
  });
  it('does not let a stale low reading win the ranking', () => {
    // C's only station read low 5 h ago, so C runs on the forecast x1.25 and
    // can't win on that stale low number; A's next-door station reads below the forecast.
    const fc = forecast();
    const readings: Reading[] = [
      { stationId: 's1', pm25: 140, observedAt: ago(1 / 3) },
      { stationId: 's2', pm25: 50, observedAt: ago(5) },
    ];
    const ests = [near, far].map((g) => estimateGround(g, stations, readings, fc, NOW));
    const rec = recommend(ests, NOW);
    // A's fresh low reading carries into its next hours, and A is the more certain; A wins.
    expect(rec.best?.groundId).toBe('A');
  });

  it('recommends the afternoon dip, time first', () => {
    const readings: Reading[] = [{ stationId: 's1', pm25: 150, observedAt: ago(0.5) }];
    const rec = recommend([estimateGround(near, stations, readings, forecast(), NOW)], NOW);
    const startIST = (Date.parse(rec.best!.start) / HOUR + 5.5) % 24;
    expect(startIST).toBeGreaterThanOrEqual(13);
    expect(startIST).toBeLessThanOrEqual(16);
    expect(rec.headline).toMatch(/^Best: \d+ PM–\d+ PM at Ground A/);
  });

  it('calls it too close when two grounds have similar fresh evidence', () => {
    const twin: Ground = { id: 'B', name: 'Ground B', lat: 28.6875, lon: 77.2217 };
    const readings: Reading[] = [{ stationId: 's1', pm25: 140, observedAt: ago(0.3) }];
    const ests = [near, twin].map((g) => estimateGround(g, stations, readings, forecast(), NOW));
    const rec = recommend(ests, NOW);
    expect(rec.tooCloseToCall).toBe(true);
    expect(rec.headline).toMatch(/too close to call/);
  });

  it('forces Indoors when outdoor sports are suspended', () => {
    const readings: Reading[] = [{ stationId: 's1', pm25: 40, observedAt: ago(0.3) }];
    const rec = recommend([estimateGround(near, stations, readings, forecast(0.3), NOW)], NOW, { suspended: true });
    expect(rec.best?.action).toBe('Indoors');
    expect(rec.headline).toMatch(/restricted by local order/);
  });
});

describe('helpers', () => {
  it('buckets freshness', () => {
    expect(freshness(0.5)).toBe('Live');
    expect(freshness(2)).toBe('Recent');
    expect(freshness(4)).toBe('Stale');
    expect(freshness(7)).toBe('Old');
  });
  it('measures overlap against the narrower range', () => {
    expect(overlapFraction([0, 10], [5, 15])).toBeCloseTo(0.5);
    expect(overlapFraction([0, 10], [20, 30])).toBe(0);
    expect(overlapFraction([2, 4], [0, 10])).toBe(1);
  });
});
