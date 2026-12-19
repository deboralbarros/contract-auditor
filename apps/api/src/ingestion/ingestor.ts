import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '../generated/audit/client';
import { AuditEngine } from '../core/rules/engine';
import { buildRuleContext } from '../core/rules/context';
import { Finding } from '../core/rules/types';
import { formatBrl } from '../core/parsing/money';
import { segmentClauses } from '../core/parsing/clauses';
import { buildTimelineEvents } from '../core/timeline/timeline-events';
import { IsoDate } from '../core/types';
import { isoToDb, isoToDbOrNull } from '../infra/db-dates';
import { SourceReader } from './source-reader';

export interface IngestSummary {
  contract: string;
  findings: number;
  created: number;
  refreshed: number;
  reopened: number;
  superseded: number;
}

/**
 * Consolidates one contract from the read-only source into the own model and (re)runs the audit.
 * Idempotent and safe under parallel runs: a per-contract advisory lock serialises writers, children are replaced
 * atomically, and exceptions are upserted by `dedupeKey`. Human decisions are never overwritten.
 */
export class Ingestor {
  private readonly log = new Logger(Ingestor.name);

  constructor(
    private readonly source: SourceReader,
    private readonly audit: PrismaClient,
    private readonly engine: AuditEngine,
  ) {}

  async runAll(today: IsoDate): Promise<IngestSummary[]> {
    const codes = await this.source.listContractCodes();
    const out: IngestSummary[] = [];
    for (const code of codes) out.push(await this.ingestContract(code, today));
    return out;
  }

  async ingestContract(code: string, today: IsoDate): Promise<IngestSummary> {
    const input = await this.source.loadAuditInput(code, today);
    const docs = await this.source.loadDocuments(code);
    const ctx = buildRuleContext(input);
    const findings = this.engine.run(ctx);

    const events = buildTimelineEvents({
      terms: ctx.terms,
      addendum1Cents: input.contract.addendum1Cents,
      addendum2Cents: input.contract.addendum2Cents,
      versions: ctx.prices,
      addendumEvidence: (cents) => {
        const doc = docs.find((d) => d.type === 'ADITIVO' && d.content.includes(formatBrl(cents)));
        return doc ? { documentId: doc.id, fileName: doc.fileName, uploadedAt: doc.uploadedAt } : undefined;
      },
    });
    const linkOf = new Map(ctx.links.map((l) => [l.lineId, l]));

    return this.audit.$transaction(
      async (tx): Promise<IngestSummary> => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ingest:${code}`}))`;

        const base = {
          category: input.contract.category,
          regional: input.contract.regional,
          startDate: isoToDbOrNull(ctx.terms.startDate),
          originalEnd: isoToDbOrNull(ctx.terms.originalEnd),
          extensionEnd: isoToDbOrNull(ctx.terms.extensionEnd),
          effectiveEnd: isoToDbOrNull(ctx.terms.effectiveEnd),
          terminationCutoff: isoToDbOrNull(ctx.terms.terminationCutoff),
          ceilingCents: ctx.terms.ceilingCents,
          addendaCents: ctx.terms.addendaCents,
          issues: [...ctx.terms.issues, ...ctx.priceIssues] as unknown as Prisma.InputJsonValue,
        };
        await tx.contract.upsert({ where: { code }, create: { code, ...base }, update: base });

        // Children are derived data: replace atomically.
        await Promise.all([
          tx.contractEvent.deleteMany({ where: { contractCode: code } }),
          tx.priceVersion.deleteMany({ where: { contractCode: code } }),
          tx.measurement.deleteMany({ where: { contractCode: code } }),
          tx.invoiceEntry.deleteMany({ where: { contractCode: code } }),
          tx.legalDocument.deleteMany({ where: { contractCode: code } }),
        ]);
        await tx.contractEvent.createMany({
          data: events.map((e) => ({
            contractCode: code,
            type: e.type,
            effectiveFrom: isoToDb(e.effectiveFrom),
            effectiveTo: isoToDbOrNull(e.effectiveTo),
            title: e.title,
            description: e.description,
            amountCents: e.amountCents,
            source: e.source,
            evidence: e.evidence as Prisma.InputJsonValue,
          })),
        });
        await tx.priceVersion.createMany({
          data: ctx.prices.map((p) => ({ contractCode: code, itemCode: p.itemCode, unitCents: p.unitCents, validFrom: isoToDb(p.validFrom), validTo: isoToDbOrNull(p.validTo), addendumNo: p.addendumNo })),
        });
        await tx.measurement.createMany({
          data: input.measurements.map((m) => ({ boletimId: m.boletimId, contractCode: code, itemCode: m.itemCode, executionDate: isoToDb(m.executionDate), approvalDate: isoToDb(m.approvalDate), qty: m.qty, slaPct: m.slaPct })),
        });
        await tx.invoiceEntry.createMany({
          data: input.movements.map((m) => ({
            lineId: m.lineId,
            docNo: m.docNo,
            contractCode: code,
            boletimRef: m.boletimId,
            linkedBoletimId: linkOf.get(m.lineId)?.boletimId ?? null,
            linkMatch: linkOf.get(m.lineId)?.match ?? 'NONE',
            type: m.type,
            issueDate: isoToDb(m.issueDate),
            qty: m.qty,
            unitCents: m.unitCents,
            totalCents: m.totalCents,
            signedCents: m.type === 'ESTORNO' ? -m.totalCents : m.totalCents,
          })),
        });
        await tx.legalDocument.createMany({
          data: docs.map((d) => ({
            id: d.id,
            contractCode: code,
            type: d.type,
            fileName: d.fileName,
            uploadedAt: isoToDb(d.uploadedAt),
            content: d.content,
            contentHash: createHash('sha256').update(d.content).digest('hex'),
            clauses: segmentClauses(d.content) as unknown as Prisma.InputJsonValue,
          })),
        });

        const stats = await this.syncExceptions(tx, code, input.contract.regional, input.contract.category, findings);
        const summary = { contract: code, findings: findings.length, ...stats };
        this.log.log(JSON.stringify({ event: 'contract_ingested', ...summary }));
        return summary;
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
  }

  private async syncExceptions(tx: Prisma.TransactionClient, code: string, regional: string, category: string, findings: Finding[]) {
    const stats = { created: 0, refreshed: 0, reopened: 0, superseded: 0 };
    const existing = await tx.auditException.findMany({ where: { contractCode: code } });
    const byKey = new Map(existing.map((e) => [e.dedupeKey, e]));

    for (const f of findings) {
      const data = {
        severity: f.severity,
        boletimId: f.boletimId,
        lineIds: f.lineIds,
        title: f.title,
        summary: f.summary,
        impactCents: f.impactCents,
        calcMemory: f.calcMemory as unknown as Prisma.InputJsonValue,
        clauseTopic: f.clauseTopic,
      };
      const current = byKey.get(f.dedupeKey);
      if (!current) {
        await tx.auditException.create({ data: { ...data, contractCode: code, regional, category, ruleCode: f.ruleCode, dedupeKey: f.dedupeKey } });
        stats.created++;
      } else if (current.status === 'OPEN') {
        await tx.auditException.update({ where: { id: current.id }, data });
        stats.refreshed++;
      } else if (current.status === 'SUPERSEDED') {
        await tx.auditException.update({ where: { id: current.id }, data: { ...data, status: 'OPEN', version: { increment: 1 } } });
        stats.reopened++;
      } // APPROVED / REJECTED: the human decision stands, untouched
    }

    const produced = new Set(findings.map((f) => f.dedupeKey));
    for (const e of existing) {
      if (e.status === 'OPEN' && !produced.has(e.dedupeKey)) {
        await tx.auditException.update({ where: { id: e.id }, data: { status: 'SUPERSEDED', version: { increment: 1 } } });
        stats.superseded++;
      }
    }
    return stats;
  }
}
