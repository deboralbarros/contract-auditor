# DECISIONS.md

Decisões, premissas e limitações da entrega (Trilha B). Limite de 2 páginas.

## 1. Arquitetura em uma linha
Núcleo determinístico em TypeScript puro (`core/`) → serviços Nest finos → BFF único para o cockpit Next.js. A IA fica **fora** do caminho dos números: redige texto sobre fatos já calculados. Dinheiro trafega como **centavos inteiros**; datas como `YYYY-MM-DD`, sem fuso.

## 2. Premissas que não estão no enunciado
Escolhidas por mim, isoladas em `core/rules` e trocáveis sem mexer no motor.

| Premissa | Valor | Onde |
|---|---|---|
| Deflator de SLA (meta 98%) | ≥ 96%: 3%; ≥ 93%: 7%; abaixo: 12% | pack `LIMPEZA` |
| Limite de aditivos | 25% do teto inicial | pack `ENGENHARIA` |
| Fatura sem boletim | tolerância de 30 dias após a emissão | regra geral |
| Fatura sem `id_boletim_ref` | liga por contrato, mesma quantidade, execução ≤ emissão; um boletim por fatura | `core/balance` |
| Suspensão | não estende a vigência; invalida execução dentro do período | `core/timeline` |
| Texto jurídico ambíguo | nunca interpretado por IA: alerta `MANUAL_REVIEW_REQUIRED` | `core/parsing` |

## 3. Limitação conhecida: data de efeito dos aditivos
A origem guarda os aditivos financeiros sem data. O teto efetivo é teto inicial + aditivos, **vigente desde o início**. Avaliei o `dt_upload` do GED como data de efeito e descartei: é data de arquivamento (em `CT-2024-0101` o aditivo tem efeito retroativo a 01/09/2025 e foi arquivado em 20/10/2025) e em `CT-2024-0107` um documento traz dois aditivos. **Consequência:** faturamento acima do teto *antes* de o aditivo ser formalizado não é detectado. O `dt_upload` aparece na linha do tempo só como evidência. **Evolução:** extrair a data do texto do aditivo, com revisão humana.

## 4. Concorrência
Duas barreiras: lock otimista (`UPDATE … WHERE status='OPEN' AND version=?`, quem perde recebe 409) e `UNIQUE(Decision.exceptionId)` imposto pelo banco. Estado, decisão e log de auditoria na mesma transação. A ingestão usa advisory lock por contrato e upsert por `dedupeKey`: rodar duas vezes não duplica nem sobrescreve decisão humana. Cobertos por testes de concorrência (chamadas paralelas) e por um teste Playwright de 409.

## 5. Isolamento entre regionais
- **Escopo na query:** `tenantWhere(user)` entra no `where` de toda consulta de tenant; linhas de outra regional não saem do banco. Papel regional sem regional cadastrada não vê nada (falha fechada).
- **Duas barreiras:** CASL decide o papel antes do handler (RBAC) e confere a regional do objeto depois da busca (ABAC), caso uma query esqueça o escopo. Verifiquei por mutação: sem `tenantWhere`, 7 testes HTTP falham.
- **404 × 403:** inexistente e de outra regional dão o mesmo 404; 403 só por papel e é decidido antes de olhar o recurso, então não vaza existência. Campos de escopo extras na query/corpo dão 400.

## 6. IA: governança e resiliência
- **Humano no circuito:** a minuta só vale após aprovação de um gestor (que pode editar); aprovar só registra, nada é enviado. Origem preservada: `generatedByAi`, `edited`, hash do prompt, modelo.
- **Falha nunca atinge os dados:** `GET /exceptions/:id` não toca no pipeline de IA e a minuta roda em componente próprio. O SSE sempre termina em `done`; sem IA (timeout, 5xx, rede, sem chave, resposta inválida, circuito aberto) entra o modelo determinístico rotulado **"Gerado sem IA"**. O Q&A, sem substituto seguro, responde 503. Testado com 8 modos de falha e por mutação (19 testes falham se o fallback for removido).
- **Gateway:** timeouts (1º chunk e total), retry só em erro recuperável, circuit breaker (3 falhas, 30 s), `reset` no stream após texto parcial. Prompts tratam o texto do GED como dado, não instrução.
- **Sem SDK:** `fetch` direto na API REST do Gemini (uma dependência a menos). Validei com chave real: o `gemini-2.5-flash` estava desativado para contas novas (404, e o fallback assumiu), por isso o padrão é `gemini-3.5-flash-lite`, configurável.
- **Segredos:** a chave só vive no `.env` local; `.env.example` vazio; teste automatizado barra padrões de chave em arquivos rastreados.

## 7. Escolhas de stack e o que ficou de fora
- **TypeScript 5.9, NestJS 11, Prisma 7.10:** o TS 6 deixou de incluir `@types/node`; o Nest 12 é ESM puro e o Jest 30 não o carrega; a tag `latest` do Prisma é um RC 8.x.
- **SSE por proxy do Next:** o `EventSource` não envia `Authorization`; o JWT fica em cookie httpOnly e o proxy injeta o Bearer, repassando o corpo sem buffer (validado cedo, em `next dev` e `next start`).
- **Fora da v1:** razão (`LedgerEntry`) persistido, endpoint de ingestão (é CLI, rodada pelo `init` do compose), gerador de contratos extras, Redis (nada a cachear que o Postgres não resolva) e um terceiro pack de categoria (`TI_SERVICOS` roda só as regras gerais).
- **Testes de front:** só o fluxo crítico via Playwright, em banco clonado; sem testes unitários de componentes.
