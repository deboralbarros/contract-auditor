import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { subject } from '@casl/ability';
import { centsOf } from '../../common/money';
import { AbilityFactory } from '../../auth/abilities';
import { AuthUser } from '../../auth/auth.types';
import { tenantWhere } from '../../auth/tenant';
import { Clause } from '../../core/parsing/clauses';
import { LocatedDocument } from '../../core/parsing/clause-locator';
import { dbDateToIso, formatBrDate } from '../../core/parsing/dates';
import { categoryLabel, formatBrl } from '../../core/format/labels';
import { retrieveClauses } from '../../core/parsing/retrieval';
import { PriceVersion } from '../../core/pricing/price-versions';
import { addendaFromEvents } from '../../core/timeline/contract-terms';
import { clipTermToCutoff, coversDate, stateAt } from '../../core/timeline/state-at';
import { Prisma } from '../../generated/audit/client';
import { AuditDb } from '../../infra/audit-db';
import { appConfig } from '../../infra/config';
import { AiGateway } from '../ai/ai.gateway';
import { AskResponseDto, ContractTimelineDto } from './dto/contracts.dto';
import { ERR } from '../../common/error-messages';

const iso = (d: Date | null): string | null => (d ? dbDateToIso(d) : null);

@Injectable()
export class ContractsService {
  constructor(
    private readonly db: AuditDb,
    private readonly abilities: AbilityFactory,
    private readonly ai: AiGateway,
  ) {}

  async timeline(user: AuthUser, code: string, at?: string): Promise<ContractTimelineDto> {
    const date = at ?? appConfig().today();
    if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new BadRequestException(ERR.invalidDate);

    const c = await this.scoped(user, code, { events: { orderBy: [{ effectiveFrom: 'asc' }, { id: 'asc' }] }, prices: true });
    const prices: PriceVersion[] = c.prices.map((p) => ({ itemCode: p.itemCode, unitCents: centsOf(p.unitCents), validFrom: dbDateToIso(p.validFrom), validTo: iso(p.validTo), addendumNo: p.addendumNo }));
    const suspensions = c.events.filter((e) => e.type === 'SUSPENSION').map((e) => ({ from: dbDateToIso(e.effectiveFrom), to: iso(e.effectiveTo) ?? dbDateToIso(e.effectiveFrom) }));

    const state = stateAt(
      {
        code: c.code,
        startDate: iso(c.startDate),
        originalEnd: iso(c.originalEnd),
        extensionEnd: iso(c.extensionEnd),
        effectiveEnd: iso(c.effectiveEnd),
        terminationCutoff: iso(c.terminationCutoff),
        suspensions,
        ceilingCents: centsOf(c.ceilingCents),
        addendaCents: centsOf(c.addendaCents),
        addenda: addendaFromEvents(c.events.filter((e) => e.type === 'ADDENDUM_VALUE').map((e) => ({ title: e.title, effectiveFrom: dbDateToIso(e.effectiveFrom), amountCents: e.amountCents == null ? null : centsOf(e.amountCents), evidence: e.evidence }))),
        issues: [],
      },
      prices,
      date,
    );

    return {
      contract: { code: c.code, category: c.category, regional: c.regional, startDate: iso(c.startDate), effectiveEnd: iso(c.effectiveEnd), ceilingCents: centsOf(c.ceilingCents), addendaCents: centsOf(c.addendaCents), issues: c.issues as unknown[] },
      at: date,
      stateAt: { status: state.status, ceilingCents: state.ceilingCents, pricesInForce: state.pricesInForce },
      events: c.events.map((e) => {
        const from = dbDateToIso(e.effectiveFrom);
        const to = clipTermToCutoff({ type: e.type, effectiveFrom: from, effectiveTo: iso(e.effectiveTo) }, iso(c.terminationCutoff));
        return {
          type: e.type,
          title: e.title,
          description: e.description,
          effectiveFrom: from,
          effectiveTo: to,
          amountCents: e.amountCents == null ? null : centsOf(e.amountCents),
          source: e.source,
          evidence: e.evidence as Record<string, unknown>,
          inForce: coversDate({ from, to }, date),
        };
      }),
    };
  }

  /** Q&A grounded on the contract's own clauses. Retrieval is deterministic; the model only phrases the answer. */
  async ask(user: AuthUser, code: string, question: string): Promise<AskResponseDto> {
    if (!this.abilities.build(user).can('ask', 'Contract')) throw new NotFoundException(ERR.contractNotFound); // unreachable: guarded by the controller
    const c = await this.scoped(user, code, {
      documents: { select: { id: true, type: true, fileName: true, uploadedAt: true, clauses: true } },
      exceptions: { where: { status: 'OPEN' }, select: { title: true, summary: true } },
    });

    const docs: LocatedDocument[] = c.documents.map((d) => ({ id: d.id, type: d.type, fileName: d.fileName, uploadedAt: dbDateToIso(d.uploadedAt), clauses: d.clauses as unknown as Clause[] }));
    const clauses = retrieveClauses(question, docs, 3);
    const summary = [
      `Categoria ${categoryLabel(c.category)}, regional ${c.regional}.`,
      `Vigência efetiva: ${c.startDate ? formatBrDate(dbDateToIso(c.startDate)) : '?'} a ${c.effectiveEnd ? formatBrDate(dbDateToIso(c.effectiveEnd)) : '?'}.`,
      `Teto efetivo: ${formatBrl(centsOf(c.ceilingCents))}.`,
    ];

    let answer: string;
    try {
      answer = await this.ai.complete({ task: 'ASK', question, facts: { contract: { code: c.code, category: c.category, regional: c.regional }, summary, clauses, openExceptions: c.exceptions } });
    } catch {
      // A question has no safe deterministic substitute: tell the user plainly. Nothing else in the app is affected.
      throw new ServiceUnavailableException(ERR.assistantUnavailable);
    }

    return {
      answer,
      sources: clauses.map((s) => ({ documentId: s.documentId, fileName: s.fileName, ref: s.ref, title: s.title, text: s.text })),
      generatedByAi: true,
      mode: this.ai.provider.mode,
      model: this.ai.provider.model,
      disclaimer: 'Resposta gerada por IA a partir das cláusulas acima. Não substitui parecer jurídico.',
    };
  }

  /** Tenant scope is in the query; the CASL check is a second, independent line of defence. */
  private async scoped<I extends Prisma.ContractInclude>(user: AuthUser, code: string, include: I): Promise<Prisma.ContractGetPayload<{ include: I }>> {
    const c = await this.db.contract.findFirst({ where: { code, ...tenantWhere(user) }, include });
    if (!c || !this.abilities.build(user).can('read', subject('Contract', c) as never)) throw new NotFoundException(ERR.contractNotFound);
    return c as Prisma.ContractGetPayload<{ include: I }>;
  }
}
