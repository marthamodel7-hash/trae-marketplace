/**
 * Full JSON backup of every table in the connected database.
 * Usage: DATABASE_URL="postgresql://..." node scripts/backup-db.cjs [outDir]
 * (pg_dump can't be used against Neon PG18 from a PG17 client, so this walks
 * information_schema and dumps each table as JSON.)
 */
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('../node_modules/@prisma/client');

const outDir = process.argv[2] || path.join(process.cwd(), 'backups');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const p = new PrismaClient();

(async () => {
  const tables = await p.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name`,
  );
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `trae-db-${stamp}.json`);
  const dump = { createdAt: new Date().toISOString(), tables: {} };
  for (const t of tables) {
    const name = t.table_name;
    try {
      const rows = await p.$queryRawUnsafe(`SELECT * FROM "${name}"`);
      dump.tables[name] = rows;
      console.log(`  ${name}: ${rows.length} rows`);
    } catch (e) {
      console.log(`  ${name}: SKIPPED (${e.message.split('\n')[0]})`);
    }
  }
  fs.writeFileSync(outFile, JSON.stringify(dump, null, 1));
  const total = Object.values(dump.tables).reduce((a, r) => a + r.length, 0);
  console.log(`Backup written: ${outFile} (${Object.keys(dump.tables).length} tables, ${total} rows)`);
  await p.$disconnect();
})().catch((e) => {
  console.error('BACKUP FAILED', e.message);
  process.exit(1);
});