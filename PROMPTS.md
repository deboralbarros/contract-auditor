# PROMPTS.md

Registro dos principais prompts dados à IA (Claude Code) durante o desenvolvimento e dos ajustes manuais feitos pela autora. Atualizado no momento em que cada item acontece.

## 1. Prompt inicial: plano antes do código
**Prompt (resumo):** Trilha B do desafio técnico (BFF NestJS multi-tenant + Cockpit Next.js + DECISIONS.md + PROMPTS.md). Regras: planejar antes de codificar e esperar aprovação; cálculos 100% determinísticos e sem IA (a IA só gera minuta e responde Q&A, com aprovação humana); núcleo em TypeScript puro separado dos controllers; PROMPTS.md desde o início; código em inglês e interface/documentos em pt-BR; commits pequenos; sem dependências sem justificativa; README e Swagger completos; `GEMINI_MODE=mock|real`.
**Resultado:** plano com arquitetura, modelo de dados, tratamento das armadilhas das tabelas de origem, motor de regras, endpoints, telas, testes e ordem de execução.

## 2. Aprovação do plano, com ajustes manuais da autora
Ajustes decididos por mim sobre o plano proposto:
1. Dinheiro em `number` de centavos (ou Decimal), não `BigInt`, por causa da serialização JSON.
2. Cortar da v1: `LedgerEntry` persistido, `IngestionRun`/endpoint de ingestão e gerador de contratos extras. Usar 2 packs de categoria em vez de 3.
3. Validar cedo que o SSE chega em tempo real através do proxy do Next.
4. Listar no DECISIONS.md as regras que não estão no enunciado (deflator de SLA, limite de aditivo) como premissas.
5. Começar pelo seed realista, com os textos jurídicos, porque o parser depende deles.

## 3. Seed realista das tabelas de origem
**Prompt:** começar pelo seed (item 5 acima).
**Resultado:** DDL das 5 tabelas em `src` (role `app` somente leitura, verificado) e seed com 12 contratos, cada um desenhado para um caso de borda, mais 18 anexos GED com cláusulas literais.
**Ajuste manual:** a porta do Postgres do compose passou a ser `DB_PORT` (padrão 5440) porque 5432, 5433 e 5439 já estavam ocupadas na minha máquina.
