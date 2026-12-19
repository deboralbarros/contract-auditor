# DECISIONS.md

Decisões de arquitetura, premissas e limitações. Documento limitado a 2 páginas; versão final será revisada na entrega.

## Premissas que não estão no enunciado
O enunciado não define estes parâmetros. Foram escolhidos por mim, estão em `apps/api/src/core/rules/context.ts` e nos packs de categoria, e podem ser trocados sem alterar o motor.

| Premissa | Valor adotado | Onde |
|---|---|---|
| Deflator de SLA (meta 98%) | SLA ≥ 96%: 3%; ≥ 93%: 7%; abaixo: 12% | pack `LIMPEZA` |
| Limite de aditivos | 25% do teto inicial | pack `ENGENHARIA` |
| Tolerância para fatura sem boletim | 30 dias após a emissão | regra geral |
| Vínculo de fatura sem `id_boletim_ref` | mesmo contrato, mesma quantidade, execução até a emissão; cada boletim é usado uma vez | `core/balance/reconciliation.ts` |
| Suspensão | não estende a vigência; só torna inválida a execução dentro do período | `core/timeline` |
| Texto jurídico ambíguo | nunca interpretado por IA; vira alerta `MANUAL_REVIEW_REQUIRED` | `core/parsing/legal-notes.ts` |

## Limitação: data de efeito dos aditivos
A origem registra os aditivos financeiros em `vl_aditivo_1/2` **sem data**. O teto efetivo é calculado como teto inicial + aditivos, **vigente desde o início do contrato**.

Avaliei usar o `dt_upload` do GED como data de efeito aproximada e descartei, pelos dados do seed:
- `dt_upload` é a data de arquivamento, não de efeito. No contrato `CT-2024-0101` o aditivo declara efeito retroativo a 01/09/2025, mas foi arquivado em 20/10/2025.
- Em `CT-2024-0107` um único documento traz os dois aditivos, então a coluna não corresponde a um upload.
- Nenhum achado do seed mudaria, e o risco seria gerar falso positivo ou falso negativo justamente nos casos de retroatividade.

**Consequência:** um faturamento acima do teto *antes* de o aditivo ser formalizado não é detectado. O `dt_upload` aparece na linha do tempo apenas como evidência (o documento é ligado ao aditivo pelo valor). **Evolução:** extrair a data de efeito do próprio texto do aditivo, com revisão humana.

## Versões fixadas
- **TypeScript 5.9.3:** o 6.0 deixou de incluir `@types/node` automaticamente e quebrou o build até declarar `types`.
- **NestJS 11 (CJS):** o 12 é ESM puro e o Jest 30 não o carrega em CommonJS. Migrar a API para ESM exigiria extensões `.js` em todos os imports e o modo experimental do Jest, sem benefício para este escopo.
- **Prisma 7.10.1:** a tag `latest` do npm é um release candidate 8.x.

## Concorrência nas decisões
Duas barreiras independentes: (1) lock otimista, um único `UPDATE ... WHERE status = 'OPEN' AND version = ?`, em que quem perde recebe 409 (`ALREADY_DECIDED` ou `STALE_VERSION`); (2) `UNIQUE(Decision.exceptionId)`, que o banco impõe mesmo se a aplicação for contornada. A mudança de estado, a decisão e o log de auditoria são uma transação só. A ingestão usa um advisory lock por contrato e upsert por `dedupeKey`, então rodar duas vezes em paralelo não duplica nada e nunca sobrescreve uma decisão humana.

## Isolamento entre regionais
- **Escopo na query:** `tenantWhere(user)` entra no `where` de toda consulta de dados de tenant (listagem, detalhe, linha do tempo, decisão, `/ask`). Linhas de outra regional nunca saem do banco. Usuário de papel regional sem regional cadastrada não vê nada (falha fechada).
- **Duas barreiras:** o CASL declara o que cada papel pode fazer (RBAC) e a condição de regional sobre o objeto (ABAC). Ele corta o papel antes do handler e confere o objeto depois da busca, caso uma query esqueça o escopo.
- **404 e 403:** recurso inexistente e recurso de outra regional respondem 404 com corpo idêntico, para não revelar o que existe. 403 só quando o papel não pode executar a operação, e é decidido antes de olhar o recurso, então também não revela nada. Um auditor que tenta aprovar recebe 403 mesmo em exceção de outra regional.
- **Parâmetros de escopo recusados:** campos desconhecidos na query ou no corpo geram 400 (`forbidNonWhitelisted`), então `?regional=NORDESTE` não amplia nada.

## IA: governança e resiliência
- **Fronteira:** a IA só redige a minuta e responde o Q&A. Valores, datas, vigência e saldo vêm do `core` determinístico; o prompt os entrega prontos e proíbe refazer cálculos. O texto do GED vai marcado como dado, não como instrução.
- **Aprovação humana:** a minuta só vale após aprovação de um gestor, que pode editá-la; a aprovação apenas registra, nada é enviado. A origem é preservada (`generatedByAi`, `edited`, hash do prompt e modelo).
- **Falha nunca atinge os dados:** `GET /exceptions/:id` não toca no pipeline de IA. O stream da minuta termina sempre em `done`; se a IA falha (timeout, 5xx, rede, chave ausente, resposta inválida, circuito aberto), entra um modelo determinístico rotulado "Gerado sem IA". O Q&A, sem substituto seguro, devolve 503 claro.
- **Resiliência:** timeouts do primeiro chunk e total, retry só para erros recuperáveis (429/5xx/rede), circuit breaker (3 falhas, 30 s), `reset` no stream quando uma tentativa falha depois de emitir texto.
- **Sem SDK:** o adaptador Gemini usa `fetch` direto para a API REST de streaming, evitando uma dependência; validado manualmente contra a API real (minuta e Q&A). Modelos mudam: o padrão é configurável por `GEMINI_MODEL`, e uma indisponibilidade cai no fallback rotulado.
- **Cache de minuta:** reaproveita só texto gerado pelo mesmo modelo para os mesmos fatos, para a tela recarregar sem gastar uma chamada.
- **Segredos:** a chave só existe no `.env` local (ignorado pelo git). O `.env.example` tem a variável vazia, e um teste automatizado impede que um arquivo rastreado contenha um padrão de chave real.
