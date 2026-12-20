import { describe, expect, it } from 'vitest';
import { chanceOver, hoursBetween, outlook, wetSoon, type RainHour } from './rain';

const NOW = '2026-12-19T18:01:23Z';
/** Hourly rain from 18:00 UTC, one entry per [prob, mm, code]. */
const day = (...h: [number, number, number][]): RainHour[] =>
  h.map(([prob, mm, code], i) => ({ time: new Date(Date.parse('2026-12-19T18:00:00Z') + i * 3_600_000).toISOString(), prob, mm, code }));
const dry = (n: number) => Array.from({ length: n }, (): [number, number, number] => [5, 0, 3]);

describe('rain', () => {
  it('takes the hours that overlap a window, the current hour included', () => {
    const h = day(...dry(6));
    expect(hoursBetween(h, NOW, '2026-12-19T20:00:00Z').map((x) => x.time.slice(11, 16))).toEqual(['18:00', '19:00']);
  });

  it('gives a window the chance of its wettest hour', () => {
    expect(chanceOver(day([10, 0, 3], [60, 1, 61], [30, 0, 3]))).toBe(60);
    expect(chanceOver([])).toBe(0);
  });

  it('stays quiet when the next day is dry', () => {
    const o = outlook(day(...dry(30)), NOW);
    expect(o).toMatchObject({ alert: false, thunder: false, rainingNow: false, first: null, now: 5 });
  });

  it('alerts from the first hour likely to be wet, and finds the peak', () => {
    const o = outlook(day(...dry(5), [55, 0.4, 61], [80, 2, 63], [40, 0.2, 61], ...dry(20)), NOW);
    expect(o.alert).toBe(true);
    expect(o.first?.time).toBe('2026-12-19T23:00:00.000Z');
    expect(o.peak?.prob).toBe(80);
    expect(o.totalMm).toBeCloseTo(2.6);
  });

  it('ignores rain more than a day out', () => {
    expect(outlook(day(...dry(26), [90, 5, 63]), NOW).alert).toBe(false);
  });

  it('flags thunderstorms even below the rain threshold', () => {
    const o = outlook(day(...dry(3), [35, 0.3, 95], ...dry(10)), NOW);
    expect(o).toMatchObject({ alert: true, thunder: true });
  });

  it('is wet soon only for rain now or within three hours', () => {
    expect(wetSoon(day([20, 0.6, 61], ...dry(10)), NOW)).toBe(true);
    expect(wetSoon(day(...dry(2), [60, 1, 61], ...dry(10)), NOW)).toBe(true);
    expect(wetSoon(day(...dry(5), [90, 3, 63], ...dry(10)), NOW)).toBe(false);
  });
});
