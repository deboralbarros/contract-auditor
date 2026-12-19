# DECISIONS.md

Decisões, premissas e limitações da entrega (Trilha B). Limite de 2 páginas.

## 1. Arquitetura em uma linha
Núcleo determinístico em TypeScript puro (`core/`) → serviços Nest finos → BFF único para o cockpit Next.js. A IA fica **fora** do caminho dos números: redige texto sobre fatos já calculados. Dinheiro trafega como **centavos inteiros**; datas como `YYYY-MM-DD`, sem fuso.

## 2. Premissas que não estão no enunciado
Escolhidas por mim, isoladas em `core/rules` e trocáveis sem mexer no motor.

| Premissa | Valor | Onde |
|---|---|---|
| Deflator de SLA (meta 98%) | ≥ 96%: 3%; ≥ 93%: 7%; abaixo: 12% | pack `LIMPEZA` |
| Deflator de SLA de TI (meta 98%) | ≥ 96%: 2%; ≥ 93%: 5%; abaixo: 10% | pack `TI_SERVICOS` |
| Tolerância de preço de TI | até R$ 0,01 por unidade não gera exceção (nas demais categorias, nenhuma) | pack `TI_SERVICOS`, lida pela regra geral de preço |
| Limite de aditivos | 25% do teto inicial | pack `ENGENHARIA` |
| Fatura sem boletim | tolerância de 30 dias após a emissão | regra geral |
| Fatura sem `id_boletim_ref` | liga por contrato, mesma quantidade, execução ≤ emissão; um boletim por fatura | `core/balance` |
| Suspensão | não estende a vigência; invalida execução dentro do período | `core/timeline` |
| Texto jurídico ambíguo | nunca interpretado por IA: alerta `MANUAL_REVIEW_REQUIRED` | `core/parsing` |

## 3. Por que a origem é SQL puro (`db/source`) e não um schema Prisma
- **A origem não é do app.** O enunciado descreve tabelas de sistemas legados. Modelá-las com `prisma migrate` diria que o app as possui e poderia alterá-las. Os `.sql` simulam um banco que já existia: DDL com as armadilhas reais (referências nulas, datas e prazos em texto livre) e seed com 12 contratos, um para cada caso de borda.
- **Somente leitura imposto pelo banco.** O role `app` tem `SELECT` em `src` e nada mais (`99_grants.sql`); a ingestão não consegue escrever na origem nem por engano. A garantia está no Postgres, não em convenção.
- **Tipos sem `$queryRaw`.** O Prisma só **introspecta** (`db pull`) para gerar `source/schema.prisma`; o modelo próprio (`audit`) é outro schema Prisma, com migrações. Assim o `migrate` nunca enxerga `src`.
- **Reprodutível.** O Postgres executa os scripts na criação do volume, então `docker compose up` entrega o mesmo cenário a qualquer pessoa. **Custo:** mudar o seed exige `docker compose down -v`.

## 4. Limitação conhecida: data de efeito dos aditivos
A origem guarda os aditivos financeiros sem data. O parser determinístico lê a data **no texto do aditivo** quando ela está escrita ("com efeitos retroativos a DD/MM/AAAA", "a partir de DD/MM/AAAA"): o evento passa a valer nessa data (`dateBasis: STATED_IN_TEXT`) e a regra de saldo usa o teto vigente em cada lançamento, então faturamento acima do teto anterior ao aditivo é detectado. Em documentos com vários aditivos, só a parte que cita o valor é lida.

**A limitação só vale quando o texto não informa a data** (hoje `CT-2024-0106` e `CT-2024-0107`): o aditivo segue vigente desde o início (`ASSUMED_FROM_START`) e aparece marcado como "data de efeito não informada, requer revisão humana" na linha do tempo e na memória de cálculo. Nesses casos, faturamento acima do teto *antes* da formalização continua não detectado. Data inválida, em conflito ou anterior ao início do contrato **não é presumida**: cai no mesmo caminho, com o motivo registrado. O `dt_upload` do GED nunca é data de efeito (é data de arquivamento); aparece só como evidência. Limite do parser: ele reconhece frases fixas; redações novas viram "não informada" até alguém ensiná-las.

## 5. Concorrência
Duas barreiras: lock otimista (`UPDATE … WHERE status='OPEN' AND version=?`, quem perde recebe 409) e `UNIQUE(Decision.exceptionId)` imposto pelo banco. Estado, decisão e log de auditoria na mesma transação. A ingestão usa advisory lock por contrato e upsert por `dedupeKey`: rodar duas vezes não duplica nem sobrescreve decisão humana., com testes paralelos e um teste Playwright de 409.

## 6. Isolamento entre regionais
- **Escopo na query:** `tenantWhere(user)` entra no `where` de toda consulta de tenant; linhas de outra regional não saem do banco. Papel regional sem regional cadastrada não vê nada (falha fechada).
- **Duas barreiras:** CASL decide o papel antes do handler (RBAC) e confere a regional do objeto depois da busca (ABAC), caso uma query esqueça o escopo.
- **404 × 403:** inexistente e de outra regional dão o mesmo 404; 403 só por papel e é decidido antes de olhar o recurso, então não vaza existência. Campos de escopo extras na query/corpo dão 400.

## 7. IA: governança e resiliência
- **Humano no circuito:** a minuta só vale após aprovação de um gestor, que pode editá-la; aprovar só registra, nada é enviado. Ficam gravados `generatedByAi`, `edited`, hash do prompt e modelo.
- **Falha nunca atinge os dados:** `GET /exceptions/:id` não toca no pipeline de IA e a minuta roda em componente próprio. O SSE sempre termina em `done`: sem IA (timeout, 5xx, rede, sem chave, resposta inválida, circuito aberto) entra o modelo determinístico rotulado **"Gerado sem IA"**. O Q&A, sem substituto seguro, responde 503. Testado com 8 modos de falha.
- **Gateway:** timeouts (1º chunk e total), retry só em erro recuperável, circuit breaker (3 falhas, 30 s), `reset` após texto parcial. O texto do GED vai ao prompt como dado, não como instrução.
- **Sem SDK:** `fetch` direto na API REST do Gemini. Com chave real, o `gemini-2.5-flash` estava desativado para contas novas (404, e o fallback assumiu); o padrão é `gemini-3.5-flash-lite`, configurável.
- **Segredos:** a chave só vive no `.env` local; `.env.example` vazio; um teste barra padrões de chave em arquivos rastreados.

## 8. Stack e o que ficou de fora
- **TypeScript 5.9, NestJS 11, Prisma 7.10:** o TS 6 deixou de incluir `@types/node`; o Nest 12 é ESM puro e o Jest 30 não o carrega; o `latest` do Prisma é um RC 8.x.
- **SSE via proxy do Next:** o `EventSource` não envia `Authorization`; o JWT fica em cookie httpOnly e o proxy injeta o Bearer, repassando o corpo sem buffer (validado cedo).
- **Fora da v1:** razão persistido, endpoint de ingestão (é CLI, rodada pelo `init` do compose), gerador de contratos extras, Redis e packs para outras categorias (as três do seed têm pack próprio). No front, só o fluxo crítico tem teste (Playwright, banco clonado).
