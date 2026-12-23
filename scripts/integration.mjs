// Runs the real-PostgreSQL integration tests (tests/integration) against a throwaway embedded database.
// If you have your own Postgres: TEST_DATABASE_URL=postgresql://... npx vitest run   (WARNING: wipes its public schema)
import EmbeddedPostgres from 'embedded-postgres';
import { spawnSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
const dir = path.join(os.tmpdir(), 'brewflow-int-pg'); fs.rmSync(dir, { recursive: true, force: true });
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'brewflow', password: 'brewflow', port: 5434, persistent: false, createPostgresUser: true });
await pg.initialise(); await pg.start(); await pg.createDatabase('brewflow');
const r = spawnSync('npx', ['vitest', 'run'], { stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: 'postgresql://brewflow:brewflow@localhost:5434/brewflow' } });
await pg.stop(); process.exit(r.status ?? 1);
