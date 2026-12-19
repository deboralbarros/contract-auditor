#!/usr/bin/env node
// Usage: node e2e/db.cjs create|drop
// The e2e run never touches the demo data: it clones the current database into `auditor_e2e`, runs its own API and
// web against the clone, and drops it afterwards. (Playwright starts web servers before globalSetup, so the
// clone is created by the API server's start command.)
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');

const E2E_DB = 'auditor_e2e';
const compose = resolve(__dirname, '../../../docker-compose.yml');
const dc = (args, input) => execFileSync('docker', ['compose', '-f', compose, 'exec', '-T', 'db', ...args], { input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'inherit'] });
const psql = (args, input) => dc(['psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], input);

function drop() {
  psql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${E2E_DB} WITH (FORCE)`]);
}

function create() {
  drop();
  psql(['-d', 'postgres', '-c', `CREATE DATABASE ${E2E_DB}`]);
  psql(['-d', E2E_DB], dc(['pg_dump', '-U', 'postgres', 'auditor']));
  // Deterministic start: every exception open, no decisions or drafts carried over from the demo database.
  psql(['-d', E2E_DB], `DELETE FROM audit."Decision"; DELETE FROM audit."AiDraft"; UPDATE audit."AuditException" SET status='OPEN', version=0;`);
}

const action = process.argv[2];
if (action === 'create') create();
else if (action === 'drop') drop();
else {
  console.error('usage: db.cjs create|drop');
  process.exit(2);
}
