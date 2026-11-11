import { execSync } from 'node:child_process';
import { config as loadEnv } from 'dotenv';

/**
 * Runs once in the main vitest process before any worker starts.
 * Creates an ISOLATED test database (trae_test) — the dev database is never touched.
 * Workers also load .env.test themselves via setup.ts (env may not propagate).
 */
export default function globalSetup(): void {
  const loaded = loadEnv({ path: '.env.test' });
  const url = loaded.parsed?.DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error('Tests must run with .env.test (isolated DATABASE_URL) — refusing to use the dev database.');
  }
  if (!url.includes('trae_test')) {
    throw new Error(`DATABASE_URL must point at the isolated test database (trae_test), got "${url}".`);
  }
  process.env.DATABASE_URL = url;
  // Fresh schema for every run; --skip-generate because the client is already generated.
  execSync('node node_modules/prisma/build/index.js db push --skip-generate --force-reset', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
