import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { env } from '$amplify/env/ingest';
import { complexCells } from '../shared/geo';
import { openaqRateRemaining, takeSnapshot } from '../shared/sources';
import { decodeSnapshot, encodeSnapshot } from '../shared/store';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.TABLE_NAME!;
const DAY_S = 86_400;
const FORECAST_TTL_MS = 3 * 3_600_000;

export const handler = async () => {
  const prevItem = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: 'SNAPSHOT', SK: 'LATEST' } }));
  const prev = prevItem.Item?.data ? decodeSnapshot(prevItem.Item.data) : undefined;
  // Forecasts only for grid cells that hold a sports complex, and only every few hours.
  const reuse = prev?.forecastAt && Date.now() - Date.parse(prev.forecastAt) < FORECAST_TTL_MS ? prev : undefined;
  const snap = await takeSnapshot(complexCells(), env.OPENAQ_API_KEY, reuse);
  const nowS = Math.floor(Date.parse(snap.fetchedAt) / 1000);
  const data = encodeSnapshot(snap);

  // The latest snapshot is what the recommend function reads; timestamped
  // copies let us replay any moment from the last 3 days.
  await db.send(new PutCommand({ TableName: TABLE, Item: { PK: 'SNAPSHOT', SK: 'LATEST', fetchedAt: snap.fetchedAt, data } }));
  await db.send(
    new PutCommand({
      TableName: TABLE,
      Item: { PK: 'SNAPSHOT', SK: snap.fetchedAt, fetchedAt: snap.fetchedAt, data, ttl: nowS + 3 * DAY_S },
    }),
  );

  // Per-station history keyed on the station's own timestamp, so a station
  // that stops reporting writes nothing new and its gap is visible. Only
  // readings that changed since the last run are written.
  const seen = new Set(prev?.readings.map((r) => `${r.stationId}|${r.observedAt}`) ?? []);
  const items = snap.readings
    .filter((r) => !seen.has(`${r.stationId}|${r.observedAt}`))
    .map((r) => ({
      PutRequest: {
        Item: {
          PK: `STATION#${r.stationId}`,
          SK: `R#${r.observedAt}`,
          pm25: r.pm25,
          pm10: r.pm10,
          observedAt: r.observedAt,
          ttl: nowS + 7 * DAY_S,
        },
      },
    }));
  for (let i = 0; i < items.length; i += 25) {
    await db.send(new BatchWriteCommand({ RequestItems: { [TABLE]: items.slice(i, i + 25) } }));
  }

  const ages = snap.readings.map((r) => (Date.parse(snap.fetchedAt) - Date.parse(r.observedAt)) / 3_600_000);
  const sorted = [...ages].sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      msg: 'ingest complete',
      stations: snap.stations.length,
      readings: snap.readings.length,
      newReadings: items.length,
      medianReadingAgeH: sorted.length ? sorted[Math.floor(sorted.length / 2)].toFixed(1) : null,
      snapshotKB: Math.round(data.byteLength / 1024),
      forecastCells: Object.keys(snap.forecasts).length,
      forecastRefreshed: !reuse,
      openaqRateRemaining: openaqRateRemaining(),
    }),
  );
  return { stations: snap.stations.length, readings: snap.readings.length };
};
