import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { subject } from '@casl/ability';
import { centsOf } from '../../common/money';
import { dbDateToIso } from '../../core/parsing/dates';
import { Clause, ClauseTopicName } from '../../core/parsing/clauses';
import { locateClause } from '../../core/parsing/clause-locator';
import { AbilityFactory } from '../../auth/abilities';
import { AuthUser } from '../../auth/auth.types';
import { actorRegional, tenantWhere } from '../../auth/tenant';
import { Prisma } from '../../generated/audit/client';
import { AuditDb } from '../../infra/audit-db';
import { DecisionService } from '../decisions/decision.service';
import { DecideDto, DecisionDto, DecisionResultDto, ExceptionDetailDto, ExceptionSummaryDto, ListExceptionsQuery, PagedExceptionsDto } from './dto/exceptions.dto';

type ExceptionRow = Prisma.AuditExceptionGetPayload<object>;

const toSummary = (e: ExceptionRow): ExceptionSummaryDto => ({
  id: e.id,
  contractCode: e.contractCode,
  regional: e.regional,
  category: e.category,
  ruleCode: e.ruleCode,
  severity: e.severity,
  status: e.status,
  title: e.title,
  summary: e.summary,
  impactCents: centsOf(e.impactCents),
  boletimId: e.boletimId,
  version: e.version,
  detectedAt: e.detectedAt.toISOString(),
});

@Injectable()
export class ExceptionsService {
  constructor(
    private readonly db: AuditDb,
    private readonly abilities: AbilityFactory,
    private readonly decisions: DecisionService,
  ) {}

  /** The tenant scope is part of the WHERE: rows of other regionals are never read from the database. */
  async list(user: AuthUser, q: ListExceptionsQuery): Promise<PagedExceptionsDto> {
    const where: Prisma.AuditExceptionWhereInput = {
      ...tenantWhere(user),
      ...(q.status && { status: q.status }),
      ...(q.severity && { severity: q.severity }),
      ...(q.category && { category: q.category }),
      ...(q.ruleCode && { ruleCode: q.ruleCode }),
      ...(q.contractCode && { contractCode: q.contractCode }),
    };
    const [rows, total] = await Promise.all([
      this.db.auditException.findMany({ where, orderBy: [{ severity: 'desc' }, { impactCents: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.db.auditException.count({ where }),
    ]);
    return { items: rows.map(toSummary), total, page: q.page, pageSize: q.pageSize };
  }

  async detail(user: AuthUser, id: string): Promise<ExceptionDetailDto> {
    const row = await this.scopedOrNotFound(user, id);
    const [documents, lines, measurement, consumed, contract, decision] = await Promise.all([
      this.db.legalDocument.findMany({ where: { contractCode: row.contractCode }, select: { id: true, type: true, fileName: true, uploadedAt: true, clauses: true } }),
      this.db.invoiceEntry.findMany({ where: { lineId: { in: row.lineIds } }, orderBy: { lineId: 'asc' } }),
      row.boletimId == null ? null : this.db.measurement.findUnique({ where: { boletimId: row.boletimId } }),
      this.db.invoiceEntry.aggregate({ where: { contractCode: row.contractCode }, _sum: { signedCents: true } }),
      this.db.contract.findUniqueOrThrow({ where: { code: row.contractCode }, select: { ceilingCents: true } }),
      this.db.decision.findUnique({ where: { exceptionId: row.id }, include: { decidedBy: { select: { name: true } } } }),
    ]);

    const clause = locateClause(
      row.clauseTopic as ClauseTopicName,
      documents.map((d) => ({ id: d.id, type: d.type, fileName: d.fileName, uploadedAt: dbDateToIso(d.uploadedAt), clauses: d.clauses as unknown as Clause[] })),
    );
    const ceiling = centsOf(contract.ceilingCents);
    const consumedCents = centsOf(consumed._sum.signedCents);

    return {
      ...toSummary(row),
      calcMemory: row.calcMemory as unknown as ExceptionDetailDto['calcMemory'],
      clause: clause && { documentId: clause.documentId, documentType: clause.documentType, fileName: clause.fileName, ref: clause.ref, title: clause.title, text: clause.text },
      financials: {
        ceilingCents: ceiling,
        consumedCents,
        balanceCents: ceiling - consumedCents,
        lines: lines.map((l) => ({ lineId: l.lineId, docNo: l.docNo, type: l.type, issueDate: dbDateToIso(l.issueDate), qty: l.qty.toNumber(), unitCents: centsOf(l.unitCents), signedCents: centsOf(l.signedCents), boletimId: l.linkedBoletimId, linkMatch: l.linkMatch })),
        measurement: measurement && { boletimId: measurement.boletimId, itemCode: measurement.itemCode, executionDate: dbDateToIso(measurement.executionDate), approvalDate: dbDateToIso(measurement.approvalDate), qty: measurement.qty.toNumber(), slaPct: measurement.slaPct.toNumber() },
      },
      decision: decision && this.toDecisionDto(decision, decision.decidedBy.name),
    };
  }

  /**
   * Order of checks: (1) role-level permission -> 403, independent of the resource so it reveals nothing;
   * (2) scoped lookup -> 404 for anything outside the caller's regional; (3) domain rules -> 409/422.
   */
  async decide(user: AuthUser, id: string, dto: DecideDto): Promise<DecisionResultDto> {
    const action = dto.outcome === 'APPROVED' ? 'approve' : 'reject';
    const ability = this.abilities.build(user);
    if (!ability.can(action, 'Exception')) throw new ForbiddenException('Seu papel não permite esta operação');
    await this.scopedOrNotFound(user, id);

    const { decision, version } = await this.decisions.decide(
      id,
      { outcome: dto.outcome, reasonCode: dto.reasonCode, comment: dto.comment, contestedRule: dto.contestedRule },
      { id: user.id, regional: actorRegional(user) },
      dto.expectedVersion,
    );
    return { exceptionId: id, status: decision.outcome, version, decision: this.toDecisionDto(decision, user.name) };
  }

  private toDecisionDto(d: { outcome: DecisionDto['outcome']; reasonCode: DecisionDto['reasonCode']; comment: string | null; contestedRule: string | null; decidedAt: Date }, decidedBy: string): DecisionDto {
    return { outcome: d.outcome, reasonCode: d.reasonCode, comment: d.comment, contestedRule: d.contestedRule, decidedBy, decidedAt: d.decidedAt.toISOString() };
  }

  /** Scoped by the query itself. The CASL object check is a second, independent line of defence. */
  private async scopedOrNotFound(user: AuthUser, id: string): Promise<ExceptionRow> {
    const row = await this.db.auditException.findFirst({ where: { id, ...tenantWhere(user) } });
    if (!row || !this.abilities.build(user).can('read', subject('Exception', row) as never)) throw new NotFoundException('Exceção não encontrada');
    return row;
  }
}
