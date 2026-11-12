import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Tests run against an isolated PostgreSQL database (trae_test) — NEVER the dev "trae" DB.
// DATABASE_URL comes from .env.test, loaded in globalSetup and the per-worker setup file.
export default defineConfig({
  resolve: {
    alias: {
      'server-only': fileURLToPath(new URL('./src/lib/__tests__/server-only-stub.ts', import.meta.url)),
      '@/lib': fileURLToPath(new URL('./src/lib', import.meta.url)),
      '@/lib/*': fileURLToPath(new URL('./src/lib/*', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/lib/__tests__/**/*.test.ts'],
    globalSetup: ['./src/lib/__tests__/global-setup.ts'],
    setupFiles: ['./src/lib/__tests__/setup.ts'],
    // Shared test DB → run files serially to avoid data contention.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
