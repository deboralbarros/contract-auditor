import { AiProvider, AskRequest } from './ai.provider';

/** Deterministic stand-in for Gemini: composes an answer strictly from the retrieved clauses. */
export class MockAiProvider implements AiProvider {
  readonly mode = 'mock' as const;
  readonly model = 'mock-deterministic';

  async *generate(request: AskRequest): AsyncIterable<string> {
    const { question, facts } = request;
    if (!facts.clauses.length) {
      yield `Não encontrei nos documentos do contrato ${facts.contract.code} um trecho que responda a "${question}". Consulte o jurídico.`;
      return;
    }
    const top = facts.clauses[0];
    yield `Com base no contrato ${facts.contract.code}, a ${top.ref}${top.title ? ` (${top.title})` : ''} do documento ${top.fileName} dispõe: «${top.text}»`;
    if (facts.clauses.length > 1) yield ` Também é relevante: ${facts.clauses.slice(1).map((c) => `${c.ref} de ${c.fileName}`).join('; ')}.`;
  }
}
