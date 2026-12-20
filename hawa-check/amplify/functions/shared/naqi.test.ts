import { describe, expect, it } from 'vitest';
import { AQI_BANDS, DEFAULT_PROFILE, action, advice, stayInAbove, verdict, type Profile } from './naqi';

const kids: Profile = { group: 'sensitive', effort: 'moderate' };
const hard: Profile = { group: 'adults', effort: 'hard' };

describe('action by profile', () => {
  it('keeps Poor as Caution for adults at moderate effort', () => {
    expect(action(80)).toBe('Go');
    expect(action(150)).toBe('Caution');
    expect(action(250)).toBe('Caution');
    expect(action(350)).toBe('Indoors');
  });

  it('moves Poor to Unsafe for children, asthmatics or hard effort', () => {
    for (const p of [kids, hard]) {
      expect(action(80, p)).toBe('Go');
      expect(action(150, p)).toBe('Caution');
      expect(action(250, p)).toBe('Indoors');
      expect(stayInAbove(p)).toBe(200);
    }
    expect(stayInAbove(DEFAULT_PROFILE)).toBe(300);
  });

  it('lets a local order outrank the estimate', () => {
    expect(verdict(40, DEFAULT_PROFILE, true)).toBe('Indoors');
    expect(verdict(40, DEFAULT_PROFILE, false)).toBe('Go');
  });
});

describe('advice', () => {
  it('adds the symptom watch to Caution and Unsafe, and the asthma note only for the sensitive group', () => {
    expect(advice('Go', kids).notes).toEqual([]);
    expect(advice('Caution', DEFAULT_PROFILE).notes).toHaveLength(1);
    expect(advice('Caution', kids).notes.join(' ')).toMatch(/asthma/);
    expect(advice('Indoors', hard).notes.join(' ')).not.toMatch(/asthma/);
  });
});

describe('AQI band colours', () => {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  it('darken band by band, so the scale reads in greyscale', () => {
    const ls = AQI_BANDS.map((b) => luminance(b.color));
    for (let i = 1; i < ls.length; i++) expect(ls[i]).toBeLessThan(ls[i - 1]);
  });
});
