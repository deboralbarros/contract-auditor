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
