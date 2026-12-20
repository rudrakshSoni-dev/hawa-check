import type { LambdaFunctionURLEvent, LambdaFunctionURLResult } from 'aws-lambda';
import { gzipSync } from 'node:zlib';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { cellId, inIndia } from '../shared/geo';
import { buildMapResponse, buildNearResponse } from '../shared/response';
import type { ForecastPoint } from '../shared/score';
import { cellForecasts, expandForecast, type Snapshot } from '../shared/sources';
import { decodeSnapshot } from '../shared/store';
import replay from '../../../fixtures/india-replay.json';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.TABLE_NAME!;

type Fixture = Snapshot & { note?: string };

async function loadSnapshot(asOf?: string): Promise<Snapshot | undefined> {
  if (!asOf) {
    const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: 'SNAPSHOT', SK: 'LATEST' } }));
    return Item?.data ? decodeSnapshot(Item.data) : undefined;
  }
  const { Items } = await db.send(
    new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk AND SK <= :asOf',
      ExpressionAttributeValues: { ':pk': 'SNAPSHOT', ':asOf': asOf },
      ScanIndexForward: false,
      Limit: 1,
    }),
  );
  return Items?.[0]?.data ? decodeSnapshot(Items[0].data) : undefined;
}

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

const json = (statusCode: number, body: unknown): LambdaFunctionURLResult => ({
  statusCode,
  headers: HEADERS,
  body: JSON.stringify(body),
});

/** The all-India map is ~600 KB of JSON; gzip it when the client allows. */
function gzipJson(body: string, acceptEncoding = ''): LambdaFunctionURLResult {
  if (!/\bgzip\b/.test(acceptEncoding)) return { statusCode: 200, headers: HEADERS, body };
  return {
    statusCode: 200,
    headers: { ...HEADERS, 'content-encoding': 'gzip' },
    body: gzipSync(body).toString('base64'),
    isBase64Encoded: true,
  };
}

// Warm-container caches: the map changes only when the snapshot does (or
// every 10 minutes, as "now" moves); forecasts fetched for off-grid points.
const mapCache = new Map<string, string>();
const pointForecasts = new Map<string, ForecastPoint[]>();

async function forecastForPoint(snap: Snapshot, lat: number, lon: number): Promise<ForecastPoint[] | undefined> {
  const id = cellId(lat, lon);
  if (snap.forecasts[id]) return undefined;
  const key = `${snap.forecastAt}|${id}`;
  if (!pointForecasts.has(key)) {
    try {
      pointForecasts.set(key, expandForecast((await cellForecasts([id]))[id]));
    } catch (err) {
      console.warn(`forecast for ${id} failed: ${(err as Error).message}`);
      return [];
    }
  }
  return pointForecasts.get(key);
}

export const handler = async (event: LambdaFunctionURLEvent): Promise<LambdaFunctionURLResult> => {
  const q = event.queryStringParameters ?? {};
  const mode = q.mode === 'replay' ? 'replay' : 'live';
  const suspended = q.suspended === '1';

  let snap: Snapshot | undefined;
  let now: Date;
  let note: string | undefined;
  if (mode === 'replay') {
    const f = replay as Fixture;
    snap = f;
    now = new Date(f.fetchedAt);
    note = f.note;
  } else {
    snap = await loadSnapshot(q.asOf);
    now = q.asOf ? new Date(q.asOf) : new Date();
  }
  if (!snap) return json(503, { error: 'No data ingested yet' });
  const opts = { mode, suspended, note } as const;

  if (q.view === 'map') {
    const key = `${snap.fetchedAt}|${mode}|${suspended}|${Math.floor(now.getTime() / 600_000)}`;
    let body = mapCache.get(key);
    if (!body) {
      body = JSON.stringify(buildMapResponse(snap, now, opts));
      mapCache.clear();
      mapCache.set(key, body);
    }
    return gzipJson(body, event.headers?.['accept-encoding']);
  }

  const lat = Number(q.lat);
  const lon = Number(q.lon);
  if (!q.lat || !q.lon || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return json(400, { error: 'Use ?view=map, or ?lat=..&lon=.. for a point' });
  }
  if (!inIndia(lat, lon)) return json(400, { error: 'That point is outside India' });
  const pointForecast = await forecastForPoint(snap, lat, lon);
  return json(200, buildNearResponse(snap, lat, lon, now, opts, pointForecast));
};
