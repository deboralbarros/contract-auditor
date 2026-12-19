# Contract Auditor

Cockpit de auditoria contratual (Trilha B do desafio técnico). README em construção; esta seção cobre o que já existe.

## Banco de dados e seed

```bash
cp .env.example .env
docker compose up -d db      # Postgres em localhost:${DB_PORT:-5440}
```

O Postgres executa os scripts de `db/source/*.sql` **somente na primeira criação do volume**: schema `src` (5 tabelas de origem), role `app` somente leitura em `src`, seed com 12 contratos e anexos do GED.

> **Mudou o seed ou o DDL em `db/source`? Recrie o volume:** `docker compose down -v && docker compose up -d db`. Sem o `-v` o Postgres mantém os dados antigos e ignora os scripts.

## Tipos das tabelas de origem

`apps/api/prisma/source/schema.prisma` é gerado por introspecção; após mudar o DDL rode `npm run api -- db:pull`. Os testes e o build já regeneram o client.

## Camada própria (`audit`) e ingestão

```bash
npm install
npm run api -- db:generate    # clients Prisma (source e audit)
npm run api -- db:migrate     # cria as tabelas do schema audit
npm run api -- build
npm run api -- ingest         # consolida a origem, roda a auditoria e cria os usuários de teste (idempotente)
```

Depois de `docker compose down -v` é preciso rodar `db:migrate` e `ingest` de novo, porque o volume (e o schema `audit`) é recriado.

Usuários de teste (senha de desenvolvimento `senha123`): `auditor.sul@auditor.local`, `gestor.sul@auditor.local`, idem para `sudeste` e `nordeste`, e `corporativo@auditor.local` (lê todas as regionais).

Testes de integração (`npm run api -- test`) exigem o banco no ar (`docker compose up -d db`) e as migrations aplicadas.

## API

```bash
npm run api -- build && npm run api -- start      # API em http://localhost:3001
```

- Swagger (OpenAPI): http://localhost:3001/docs
- Login: `POST /auth/login` com um usuário de teste; use o `accessToken` como `Authorization: Bearer <token>`.

| Usuário | Papel | Regional | Pode |
|---|---|---|---|
| `auditor.<regional>@auditor.local` | Auditor regional | SUL / SUDESTE / NORDESTE | ler, rejeitar, perguntar |
| `gestor.<regional>@auditor.local` | Gestor regional | idem | ler, rejeitar, aprovar, perguntar |
| `corporativo@auditor.local` | Auditor corporativo | todas | ler e perguntar (não decide) |

Erros: 401 sem token; 403 papel sem permissão; 404 inexistente ou de outra regional; 409 conflito de decisão; 422 decisão inválida.

## IA (Gemini) e segredos

`GEMINI_MODE=mock` (padrão) não usa rede nem chave: o mock é determinístico, simula ~5,5 s de latência na minuta e pode injetar falhas (`GEMINI_MOCK_FAILURE=error|timeout|midstream`) para ver o fallback.

Para usar o Gemini de verdade, no **seu `.env` local** (que o git ignora):

```
GEMINI_MODE=real
GEMINI_API_KEY=<sua chave>
GEMINI_MODEL=gemini-3.5-flash-lite   # ajuste se o modelo mudar
```

- **Nunca** coloque a chave no `.env.example` nem em código: ele é versionado. Um teste (`src/hygiene/secrets.spec.ts`) falha se um arquivo rastreado contiver algo parecido com uma chave.
- Se a IA falhar (ou `real` sem chave), a minuta cai num modelo determinístico marcado **"Gerado sem IA"**, e os dados financeiros seguem normais.
- A minuta só vale depois da aprovação de um gestor (`POST /exceptions/:id/draft/approve`); a aprovação apenas registra.
- Em `NODE_ENV=production` defina um `JWT_SECRET` real: a API não sobe sem ele.

## Cockpit (web)

```
docker compose up -d db
npm run db:migrate --workspace apps/api && npm run api -- ingest   # uma vez
npm run start:dev --workspace apps/api                               # API em :3001
npm run dev --workspace apps/web                                     # cockpit em :3210
```

Abra http://localhost:3210 e entre com um usuário de teste (senha `senha123`). O navegador só fala com o Next; o JWT fica em cookie httpOnly e o proxy `/api/bff/*` injeta o Bearer, inclusive no SSE da minuta. Para ver o fallback, suba a API com `GEMINI_MOCK_FAILURE=error`.
