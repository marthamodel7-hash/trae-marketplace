import { config as loadEnv } from 'dotenv';

// Must run BEFORE any test module imports src/lib/db (PrismaClient reads
// DATABASE_URL at construction time). setupFiles are evaluated first.
loadEnv({ path: '.env.test', override: true });

if (!process.env.DATABASE_URL?.includes('trae_test')) {
  throw new Error(`Refusing to run tests against "${process.env.DATABASE_URL}" — expected the trae_test database.`);
}
