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
