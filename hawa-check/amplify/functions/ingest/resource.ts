import { defineFunction, secret } from '@aws-amplify/backend';

// Runs on an Amazon EventBridge schedule.
export const ingest = defineFunction({
  name: 'ingest',
  entry: './handler.ts',
  schedule: 'every 30m',
  timeoutSeconds: 180,
  memoryMB: 256,
  runtime: 20,
  environment: {
    OPENAQ_API_KEY: secret('OPENAQ_API_KEY'),
  },
});
