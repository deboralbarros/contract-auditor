import '../infra/load-env';
import 'reflect-metadata';
import { createDefaultEngine } from '../core/rules/engine';
import { createAuditClient } from '../infra/audit-client';
import { createSourceClient } from '../infra/source-client';
import { Ingestor } from '../ingestion/ingestor';
import { seedUsers } from '../ingestion/seed-users';
import { SourceReader } from '../ingestion/source-reader';

/** `npm run api -- ingest`: consolidates the source systems into the own model and re-runs the audit. Idempotent. */
async function main() {
  const source = createSourceClient();
  const audit = createAuditClient();
  const today = process.env.AUDIT_TODAY ?? new Date().toISOString().slice(0, 10);
  try {
    await seedUsers(audit);
    const summaries = await new Ingestor(new SourceReader(source), audit, createDefaultEngine()).runAll(today);
    console.table(summaries);
    console.log(JSON.stringify({ event: 'ingestion_done', today, contracts: summaries.length, findings: summaries.reduce((n, s) => n + s.findings, 0) }));
  } finally {
    await Promise.all([source.$disconnect(), audit.$disconnect()]);
  }
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
