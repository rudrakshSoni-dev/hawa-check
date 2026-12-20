// The all-India snapshot is ~300 KB of JSON, close to DynamoDB's 400 KB item
// limit and costly to write every run. Gzipped it is a fraction of that.

import { gunzipSync, gzipSync } from 'node:zlib';
import type { Snapshot } from './sources';

export function encodeSnapshot(snap: Snapshot): Uint8Array {
  return gzipSync(JSON.stringify(snap));
}

export function decodeSnapshot(data: Uint8Array): Snapshot {
  return JSON.parse(gunzipSync(data).toString('utf8')) as Snapshot;
}
