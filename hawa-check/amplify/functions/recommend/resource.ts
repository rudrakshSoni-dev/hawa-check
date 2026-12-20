import { defineFunction } from '@aws-amplify/backend';

export const recommend = defineFunction({
  name: 'recommend',
  entry: './handler.ts',
  timeoutSeconds: 30,
  memoryMB: 1024, // scoring all ~2.5k complexes is CPU-bound; Lambda CPU scales with memory
  runtime: 20,
});
