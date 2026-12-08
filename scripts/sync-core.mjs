#!/usr/bin/env node
/**
 * sync-core.mjs — push shared core files from this repo (source of truth) into the
 * portal apps (trae-admin, trae-vendor).
 *
 * Usage:
 *   node scripts/sync-core.mjs ../trae-admin ../trae-vendor
 *
 * What is synced (edit these ONLY in this repo):
 *   prisma/schema.prisma
 *   src/lib/**            (excluding __tests__)
 *   src/components/ui/**
 *   src/components/layout/portal-shell.tsx
 *   src/components/layout/portal-sign-out-button.tsx
 *   src/app/globals.css
 *
 * After syncing: run `npx prisma generate` in each target, and run
 * `prisma db push` from THIS repo only.
 */
import { cpSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ITEMS = [
  ['prisma/schema.prisma', 'prisma/schema.prisma'],
  ['src/lib', 'src/lib'],
  ['src/components/ui', 'src/components/ui'],
  ['src/components/layout/portal-shell.tsx', 'src/components/layout/portal-shell.tsx'],
  ['src/components/layout/portal-sign-out-button.tsx', 'src/components/layout/portal-sign-out-button.tsx'],
  ['src/app/globals.css', 'src/app/globals.css'],
];

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error('usage: node scripts/sync-core.mjs <targetDir> [targetDir...]');
  process.exit(1);
}

for (const t of targets) {
  const dest = resolve(t);
  if (!existsSync(dest)) {
    console.error(`skip ${t}: directory does not exist`);
    continue;
  }
  for (const [srcRel, destRel] of ITEMS) {
    const src = join(root, srcRel);
    const dst = join(dest, destRel);
    if (!existsSync(src)) {
      console.error(`missing in source: ${srcRel}`);
      process.exitCode = 1;
      continue;
    }
    mkdirSync(dirname(dst), { recursive: true });
    if (srcRel.includes('src/lib')) {
      // copy over, then drop tests
      rmSync(dst, { recursive: true, force: true });
      cpSync(src, dst, { recursive: true });
      rmSync(join(dst, '__tests__'), { recursive: true, force: true });
    } else {
      cpSync(src, dst, { recursive: true });
    }
    console.log(`synced ${srcRel} -> ${t}`);
  }
}
console.log('done. Run `npx prisma generate` in each target. `prisma db push` belongs to this repo only.');
