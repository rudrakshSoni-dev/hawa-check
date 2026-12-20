import { afterEach, describe, expect, it, vi } from 'vitest';
import { indiaLatest, type LocatedStation } from './sources';

const station = (id: string, pm25SensorId?: number, pm10SensorId?: number): LocatedStation => ({
  station: { id, name: id, lat: 28.6, lon: 77.2, kind: 'reference' },
  pm25SensorId,
  pm10SensorId,
});

// OpenAQ's per-parameter "latest" pages, keyed by parameter id (2 = PM2.5, 1 = PM10).
const latest: Record<string, { sensorsId: number; value: number; datetime: { utc: string } }[]> = {
  '2': [
    { sensorsId: 21, value: 140, datetime: { utc: '2026-12-19T17:00:00Z' } },
    { sensorsId: 22, value: 90, datetime: { utc: '2026-12-19T12:00:00Z' } },
    { sensorsId: 99, value: 10, datetime: { utc: '2026-12-19T17:00:00Z' } }, // not in India
  ],
  '1': [
    { sensorsId: 11, value: 260, datetime: { utc: '2026-12-19T17:30:00Z' } },
    { sensorsId: 12, value: 300, datetime: { utc: '2026-12-19T17:00:00Z' } },
    { sensorsId: 13, value: 200, datetime: { utc: '2026-12-19T16:00:00Z' } },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('indiaLatest', () => {
  it('pairs PM2.5 and PM10 only when they were measured within an hour', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const id = url.match(/parameters\/(\d+)\/latest/)![1];
        return new Response(JSON.stringify({ results: latest[id] }));
      }),
    );
    const readings = await indiaLatest(
      [station('a', 21, 11), station('b', 22, 12), station('c', undefined, 13), station('d', 23)],
      'key',
    );
    expect(readings).toEqual([
      { stationId: 'a', pm25: 140, pm10: 260, observedAt: '2026-12-19T17:30:00Z' },
      { stationId: 'b', pm10: 300, observedAt: '2026-12-19T17:00:00Z' }, // its PM2.5 is 5 h older
      { stationId: 'c', pm10: 200, observedAt: '2026-12-19T16:00:00Z' },
    ]);
  });
});
