import { ConflictException, ForbiddenException, Injectable, Logger, MessageEvent, NotFoundException } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AbilityFactory } from '../../auth/abilities';
import { AuthUser } from '../../auth/auth.types';
import { DraftFacts, NO_AI_LABEL, renderNotificationDraft } from '../../core/notification/draft-template';
import { AuditDb } from '../../infra/audit-db';
import { AiGateway } from '../ai/ai.gateway';
import { AiInvalidOutputError } from '../ai/ai.errors';
import { DraftRequest } from '../ai/ai.provider';
import { buildPrompt, promptHash } from '../ai/prompts';
import { ExceptionDetailDto } from '../exceptions/dto/exceptions.dto';
import { ExceptionsService } from '../exceptions/exceptions.service';
import { ApproveDraftDto, DraftDto } from './dto/drafts.dto';
import { AiDraft } from '../../generated/audit/client';
import { ERR } from '../../common/error-messages';

const MIN_LEN = 20;
const MAX_LEN = 8000;

const toFacts = (d: ExceptionDetailDto): DraftFacts => ({
  contract: { code: d.contractCode, category: d.category, regional: d.regional },
  exception: { ruleCode: d.ruleCode, title: d.title, summary: d.summary, impactCents: d.impactCents },
  calcMemory: d.calcMemory,
  clause: d.clause && { ref: d.clause.ref, title: d.clause.title, fileName: d.clause.fileName, text: d.clause.text },
});

/**
 * AI-assisted notification draft. Hard rules:
 *  - the deterministic data (`GET /exceptions/:id`) never waits for, or depends on, anything here;
 *  - whatever goes wrong with the AI ends in a deterministic template marked "Gerado sem IA", never in an error;
 *  - nothing is final until a person approves it, and approval only records it (nothing is sent anywhere).
 */
@Injectable()
export class DraftsService {
  private readonly log = new Logger(DraftsService.name);

  constructor(
    private readonly db: AuditDb,
    private readonly exceptions: ExceptionsService,
    private readonly gateway: AiGateway,
    private readonly abilities: AbilityFactory,
  ) {}

  async latest(user: AuthUser, id: string): Promise<DraftDto | null> {
    await this.exceptions.getScoped(user, id);
    const d = await this.db.aiDraft.findFirst({ where: { exceptionId: id }, orderBy: { createdAt: 'desc' } });
    return d && (await this.toDto(d));
  }

  /**
   * Opens the SSE stream. Scope and permissions fail BEFORE the stream starts (plain 404/403). From then on the
   * stream always ends with a `done` event: `READY` from the AI or `FALLBACK` from the template.
   */
  async openStream(user: AuthUser, id: string, force = false): Promise<Observable<MessageEvent>> {
    const detail = await this.exceptions.detail(user, id);
    const facts = toFacts(detail);
    const request: DraftRequest = { task: 'DRAFT', facts };
    const hash = promptHash(buildPrompt(request));

    // Reuse only text produced by THIS model for THESE exact facts (a mock draft must never be served as a real one).
    // `force` (the "Gerar de novo" button) skips the reuse: a NEW draft is created and the previous ones stay as history.
    const reusable = force ? null : await this.db.aiDraft.findFirst({ where: { exceptionId: id, promptHash: hash, model: this.gateway.provider.model, status: { in: ['READY', 'APPROVED'] }, generatedByAi: true }, orderBy: { createdAt: 'desc' } });

    return new Observable<MessageEvent>((sub) => {
      const ac = new AbortController();
      const emit = (type: string, data: object) => {
        if (!sub.closed) sub.next({ type, data });
      };

      void (async () => {
        if (reusable) {
          emit('status', { state: 'CACHED', draftId: reusable.id });
          emit('chunk', { text: reusable.content });
          emit('done', await this.donePayload(reusable));
          return;
        }

        const draft = await this.db.aiDraft.create({ data: { exceptionId: id, status: 'GENERATING', model: this.gateway.provider.model, promptHash: hash } });
        emit('status', { state: 'GENERATING', draftId: draft.id, mode: this.gateway.provider.mode, model: this.gateway.provider.model });

        let content = '';
        try {
          for await (const ev of this.gateway.stream(request, ac.signal)) {
            if (ev.type === 'reset') {
              content = '';
              emit('reset', {});
            } else {
              content += ev.text;
              emit('chunk', { text: ev.text });
            }
          }
          const text = content.trim();
          if (text.length < MIN_LEN || text.length > MAX_LEN) throw new AiInvalidOutputError('AI output failed validation');
          const saved = await this.safeUpdate(draft.id, { status: 'READY', content: text, generatedByAi: true });
          emit('done', await this.donePayload(saved ?? { ...draft, status: 'READY', content: text, generatedByAi: true }));
        } catch (err) {
          if (ac.signal.aborted) {
            await this.safeUpdate(draft.id, { status: 'FAILED', error: 'CLIENT_DISCONNECTED' });
            return;
          }
          // The whole point: the AI failing is a normal outcome, answered with the deterministic template.
          const reason = err instanceof Error ? err.constructor.name : 'UNKNOWN';
          const text = renderNotificationDraft(facts, { withoutAi: true });
          emit('fallback', { label: NO_AI_LABEL, reason: 'AI_UNAVAILABLE' });
          const saved = await this.safeUpdate(draft.id, { status: 'FALLBACK', content: text, generatedByAi: false, error: 'AI_UNAVAILABLE' });
          this.log.warn(JSON.stringify({ event: 'draft_fallback', exceptionId: id, cause: reason }));
          emit('done', await this.donePayload(saved ?? { ...draft, status: 'FALLBACK', content: text, generatedByAi: false, error: 'AI_UNAVAILABLE' }));
        }
      })()
        .catch((err) => this.log.error(JSON.stringify({ event: 'draft_stream_error', error: err instanceof Error ? err.message : 'unknown' })))
        .finally(() => sub.complete());

      return () => ac.abort(); // the browser closed the stream: stop the provider call
    });
  }

  /** Human approval. Records the final text (possibly edited); nothing is sent. Managers only. */
  async approve(user: AuthUser, id: string, dto: ApproveDraftDto): Promise<DraftDto> {
    if (!this.abilities.build(user).can('approveDraft', 'Exception')) throw new ForbiddenException(ERR.roleForbidden);
    await this.exceptions.getScoped(user, id);

    const draft = await this.db.aiDraft.findFirst({ where: { id: dto.draftId, exceptionId: id } });
    if (!draft) throw new NotFoundException(ERR.draftNotFound);

    const edited = dto.content !== undefined && dto.content.trim() !== '' && dto.content.trim() !== draft.content;
    const content = edited ? (dto.content as string).trim() : draft.content;
    // Compare-and-swap: only a finished draft can be approved, and only once.
    const swapped = await this.db.aiDraft.updateMany({ where: { id: draft.id, status: { in: ['READY', 'FALLBACK'] } }, data: { status: 'APPROVED', approvedById: user.id, approvedAt: new Date(), content, edited } });
    if (swapped.count === 0) throw new ConflictException(ERR.draftConflict);

    await this.db.auditLog.create({ data: { actorId: user.id, action: 'DRAFT_APPROVED', entity: 'AuditException', entityId: id, details: { draftId: draft.id, edited, generatedByAi: draft.generatedByAi } } });
    return this.toDto(await this.db.aiDraft.findUniqueOrThrow({ where: { id: draft.id } }));
  }

  private async safeUpdate(id: string, data: Partial<AiDraft>): Promise<AiDraft | null> {
    try {
      return await this.db.aiDraft.update({ where: { id }, data });
    } catch (err) {
      this.log.error(JSON.stringify({ event: 'draft_persist_failed', draftId: id, error: err instanceof Error ? err.message : 'unknown' }));
      return null; // the client still receives the text; persistence is best effort here
    }
  }

  private async donePayload(d: AiDraft): Promise<object> {
    return { draftId: d.id, status: d.status, content: d.content, generatedByAi: d.generatedByAi, label: d.generatedByAi ? null : NO_AI_LABEL, model: d.model };
  }

  private async toDto(d: AiDraft): Promise<DraftDto> {
    const approver = d.approvedById ? await this.db.user.findUnique({ where: { id: d.approvedById }, select: { name: true } }) : null;
    return {
      id: d.id,
      exceptionId: d.exceptionId,
      status: d.status,
      content: d.content,
      generatedByAi: d.generatedByAi,
      label: d.generatedByAi ? null : NO_AI_LABEL,
      edited: d.edited,
      model: d.model,
      error: d.error,
      createdAt: d.createdAt.toISOString(),
      approvedAt: d.approvedAt?.toISOString() ?? null,
      approvedBy: approver?.name ?? null,
    };
  }
}
