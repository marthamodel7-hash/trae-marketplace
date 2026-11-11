// Runtime stub for the `server-only` marker package. Next.js enforces this at
// bundling time; in plain Node (vitest) the real package throws on import.
// Aliased in vitest.config.ts so service modules under test can import it.
export {};
