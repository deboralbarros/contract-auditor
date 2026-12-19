# Contract Auditor

Cockpit de auditoria contratual (Trilha B, Full Stack Pleno). Um BFF seguro e multi-tenant em NestJS consolida contratos, medições, faturas e documentos do GED, aplica regras de auditoria **100% determinísticas** e entrega as exceções a um cockpit em Next.js. A IA (Gemini) só redige a minuta de notificação e responde perguntas sobre cláusulas, sempre com aprovação humana. Decisões e premissas: [`DECISIONS.md`](DECISIONS.md). Histórico dos prompts: [`PROMPTS.md`](PROMPTS.md).

## O que resolve

- Calcula a **vigência efetiva** (prorrogações, suspensões, rescisão), o **preço vigente na data de execução** e o **saldo** do contrato, sem IA.
- Detecta exceções (preço divergente, execução durante suspensão, estorno excessivo, saldo estourado, fatura sem boletim, deflator de SLA, limite de aditivos) e as põe numa fila por regional.
- No workspace da exceção mostra a **linha do tempo** com a versão em vigor na competência, a **memória de cálculo**, a **cláusula literal** e uma **minuta** gerada em streaming. Se a IA falhar, a minuta vira um modelo marcado **"Gerado sem IA"** e os dados financeiros seguem intactos.
- Decisão humana com motivo estruturado ao rejeitar, lock otimista (409 em conflito) e trilha de auditoria.

## Subir tudo (Docker)

```bash
cp .env.example .env          # opcional: só para trocar portas, GEMINI_MODE etc.
docker compose up --build
```

Sobem, nesta ordem: `db` (Postgres com o seed) → `init` (migrações + ingestão, uma vez) → `api` → `web`.

| Serviço | URL |
|---|---|
| Cockpit | http://localhost:3210 |
| API / Swagger | http://localhost:3001 / http://localhost:3001/docs |
| Postgres | localhost:5440 (`app`/`app`, banco `auditor`) |

**Porta ocupada?** `DB_PORT`, `API_PORT` e `WEB_PORT` podem ser trocadas: defina o novo valor no `.env` (ou na linha de comando, por exemplo `WEB_PORT=3310 docker compose up --build`) e abra o novo endereço.
Dentro dos contêineres nada muda; no desenvolvimento local, se trocar `DB_PORT`, use a mesma porta em `SOURCE_DATABASE_URL` e `AUDIT_DATABASE_URL`.

> **Mudou o seed ou o DDL em `db/source`?** O Postgres só executa esses scripts na criação do volume: `docker compose down -v && docker compose up --build`.

### Usuários de teste (senha `senha123`)

| Usuário | Papel | Regional | Pode |
|---|---|---|---|
| `auditor.sul@auditor.local` (idem `sudeste`, `nordeste`) | Auditor regional | própria | ler, rejeitar, perguntar |
| `gestor.sul@auditor.local` (idem `sudeste`, `nordeste`) | Gestor regional | própria | ler, rejeitar, **aprovar** exceção e minuta, perguntar |
| `corporativo@auditor.local` | Auditor corporativo | todas | ler e perguntar (não decide) |

## Arquitetura

```
 Navegador ──► Next.js (App Router) ──/api/bff/*──► NestJS BFF ──► Postgres
              cookie httpOnly (JWT)   injeta Bearer     │            ├─ schema src   (origem, somente leitura)
              SSE sem buffer                            │            └─ schema audit (modelo próprio)
                                                        └──► Gemini (ou mock) via AiGateway
```

- **Núcleo determinístico** (`core/`): TypeScript puro, sem Nest nem Prisma, testado isoladamente. Parsing de datas e do texto jurídico, linha do tempo, preço vigente, saldo, motor de regras com packs por categoria.
- **Dados:** `src` é a origem (role somente leitura, tipos gerados por `prisma db pull`); `audit` é o modelo próprio (exceções, decisões, minutas, logs), com migrações SQL. A **ingestão** é idempotente, transacional por contrato, nunca sobrescreve uma decisão humana.
- **Segurança:** JWT, RBAC e ABAC com CASL, escopo de regional **dentro da própria query**, 404 idêntico para "não existe" e "é de outra regional".
- **IA:** porta `AiProvider` com adaptador Gemini (`fetch`, sem SDK) e mock; `AiGateway` aplica timeouts, retry com backoff e circuit breaker. O SSE sempre termina em `done`.

### Estrutura de pastas

```
apps/api/            NestJS (BFF)
  prisma/            schema source (pulled) e audit (+ migrações)
  src/core/          regras puras: parsing, timeline, pricing, balance, rules, notification
  src/ingestion/     leitura da origem, consolidação, usuários de teste
  src/auth/          JWT, guards, CASL, escopo de regional
  src/modules/       exceptions, contracts, decisions, drafts, ai
  src/e2e/           testes HTTP (isolamento, resiliência da IA, contrato OpenAPI)
apps/web/            Next.js (cockpit) + e2e/ (Playwright)
db/source/           DDL e seed SQL da origem (12 contratos e textos do GED)
docker-compose.yml   db + init + api + web
```

## Desenvolvimento local (sem Docker para a app)

```bash
npm install
docker compose up -d db
npm run api -- db:migrate         # schema audit
npm run api -- build
npm run api -- ingest             # consolida, audita, cria usuários (idempotente)
npm run api -- start:dev          # API em :3001
npm run web -- dev                # cockpit em :3210
```

Tipos das tabelas de origem: após mudar o DDL, `npm run api -- db:pull`.

## Testes

| Comando | O que cobre | Requisitos |
|---|---|---|
| `npm test` (API + componentes do front) | suíte de unidade (regras e parsing puros), HTTP com banco real (isolamento de **todas** as rotas), ingestão, concorrência, resiliência da IA, contrato OpenAPI e higiene de segredos; no front, testes de componente (Vitest + Testing Library) do Select, do modal de rejeição e da linha do tempo | banco no ar + migrações |
| `npm run test:e2e` | e2e com Playwright: login, abrir exceção, rejeitar com motivo, aprovar como gestor, 409 ao repetir, Q&A, componente Select | banco no ar, Google Chrome instalado |

Os testes da API usam Postgres real (`docker compose up -d db`) e criam e removem as próprias fixtures. Já decisões tomadas à mão, na API ou no cockpit, alteram a demonstração; `docker compose down -v` volta ao estado inicial.

O Playwright **não toca nos dados de demonstração**: clona o banco para `auditor_e2e`, sobe uma API (:3101) e um web (:3211) próprios apontando para o clone e o apaga ao fim. Os testes de API são herméticos: o setup do Jest força `GEMINI_MODE=mock` e zera a chave, qualquer que seja o seu `.env`.

## Limites do que foi verificado

- **Docker:** a stack (`db` → `init` → `api` → `web`) foi validada do zero em modo mock (`GEMINI_MODE=mock`).
- **Gemini:** o Gemini real foi validado também dentro do Docker (minuta em streaming e Q&A), com o modelo padrão `gemini-3.5-flash-lite` e a chave só no `.env` local. Os testes automatizados usam sempre o mock.
- **Playwright:** exige o **Google Chrome instalado** (`channel: 'chrome'` em `apps/web/playwright.config.ts`). Para usar outro navegador, rode `npx playwright install chromium` e troque `channel` por `undefined` na configuração (ou defina `PW_CHANNEL` com outro canal, como `msedge`).
- **Interface:** os componentes de interação têm testes isolados (Select, modal de rejeição, linha do tempo) e o fluxo crítico é coberto pelo e2e. A largura estreita foi conferida só de forma visual.

## IA (Gemini)

`GEMINI_MODE=mock` (padrão) não usa rede nem chave: determinístico, simula ~5,5 s de latência na minuta e injeta falhas (`GEMINI_MOCK_FAILURE=error|timeout|midstream`) para ver o fallback. Para o Gemini real, **só no seu `.env` local** (ignorado pelo git):

A simulação de latência de 5 a 6 s existe **só no modo mock**; no modo real vale a latência verdadeira do provedor. Em nenhum dos dois os dados financeiros esperam a IA: a minuta chega por streaming, em componente independente.

```
GEMINI_MODE=real
GEMINI_API_KEY=<sua chave>
GEMINI_MODEL=gemini-3.5-flash-lite
```

Eventos do SSE (`GET /exceptions/:id/draft/stream`): `status`, `chunk`, `reset` (uma tentativa falhou após texto parcial), `fallback` e `done` (`READY` pela IA ou `FALLBACK` pelo modelo determinístico). A minuta só vale após aprovação de um gestor (`POST /exceptions/:id/draft/approve`); aprovar apenas registra, nada é enviado.

## Variáveis de ambiente (`.env.example`)

| Variável | Padrão | Uso |
|---|---|---|
| `DB_PORT` / `API_PORT` / `WEB_PORT` | 5440 / 3001 / 3210 | portas no host (veja abaixo se alguma estiver ocupada) |
| `SOURCE_DATABASE_URL`, `AUDIT_DATABASE_URL` | `app:app@localhost:5440/auditor` | conexões (no compose apontam para `db:5432`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | vazio (padrão só de dev), `8h` | em `NODE_ENV=production` a API **não sobe** sem segredo real |
| `AUDIT_TODAY` | hoje | data de referência da auditoria (`YYYY-MM-DD`) |
| `GEMINI_MODE` | `mock` | `mock` ou `real` |
| `GEMINI_API_KEY` | vazio | segredo; nunca no repositório |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | modelo do modo real |
| `GEMINI_MOCK_LATENCY_MS`, `GEMINI_MOCK_FAILURE` | `5500`, `none` | simulação do mock |
| `AI_FIRST_CHUNK_TIMEOUT_MS`, `AI_TOTAL_TIMEOUT_MS`, `AI_MAX_ATTEMPTS`, `AI_BACKOFF_MS` | `8000`, `20000`, `2`, `400` | resiliência |
| `API_URL` (web) | `http://localhost:3001` | origem da API vista pelo servidor do Next |
| `COOKIE_SECURE` (web) | `false` | `true` quando servido por HTTPS |

**Segredos:** o `.env` é ignorado pelo git e o `.env.example` só tem placeholders. Um teste (`src/hygiene/secrets.spec.ts`) falha se um arquivo rastreado contiver algo parecido com uma chave.

## Erros da API

`401` sem token · `403` papel sem permissão · `404` inexistente **ou de outra regional** · `409` conflito de decisão/minuta · `422` decisão inválida · `400` campos desconhecidos · `503` IA indisponível (só no Q&A; a minuta nunca falha, cai no fallback).
