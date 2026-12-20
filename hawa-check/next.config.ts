import type { NextConfig } from 'next';
import { existsSync, readFileSync } from 'node:fs';

// The recommend Function URL comes from Amplify's generated outputs.
const outputs = existsSync('./amplify_outputs.json')
  ? JSON.parse(readFileSync('./amplify_outputs.json', 'utf8'))
  : {};

// GitHub Pages serves the site under /<repo>; Amplify Hosting serves it at the root.
const basePath = process.env.PAGES_BASE_PATH ?? '';

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  env: {
    NEXT_PUBLIC_RECOMMEND_URL: process.env.NEXT_PUBLIC_RECOMMEND_URL ?? outputs.custom?.recommendUrl ?? '',
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
