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

## 4. Validação antecipada do SSE pelo proxy do Next (ajuste 3)
**Prompt:** validar cedo que o SSE chega em tempo real através do proxy do Next.
**Resultado:** spike com endpoint `@Sse` no Nest e route handler no Next que repassa o `body` sem buffer. Medido com `curl -N` em `next dev` e em `next build && next start` com `Accept-Encoding: gzip`: os chunks chegam com 1s de intervalo, sem compressão nem buffering. O spike será removido quando o SSE real da minuta existir.
**Ajustes manuais:** portas 3000 e 3100 já estavam ocupadas na minha máquina, então o web usa `WEB_PORT` (padrão 3210). O Next gerou um `AGENTS.md` sozinho, que removi.

## 5. Tipos das tabelas de origem via `prisma db pull` e fixação do TypeScript
**Prompt:** manter o SQL de `db/source`, mas gerar os tipos das tabelas `src` com `prisma db pull` (multiSchema) para a ingestão ler com tipos, sem `$queryRaw` solto. Verificar a compatibilidade do TypeScript 6.0 com Nest, ts-jest e Prisma e, havendo qualquer atrito, fixar o TypeScript 5.x.
**Decisão (minha, registrada aqui):**
- O SQL em `db/source` continua sendo a fonte da verdade da origem. O `db pull` apenas lê o banco e gera `prisma/source/schema.prisma`. O client gerado fica fora do git e é regerado antes de build e testes.
- Dois schemas Prisma separados: `source` (introspectado, nunca migrado, somente leitura) e `audit` (modelo próprio, com migrations). Assim o `migrate` não tenta gerenciar tabelas da origem.
- Prisma 7.10.1 (a tag `latest` do npm é um release candidate 8.x, descartado).
**Compatibilidade TS 6.0.3:** build do Nest, `tsc`, ts-jest e client do Prisma funcionaram, mas houve um atrito: o TS 6 não inclui mais `@types/node` automaticamente (`Cannot find name 'process'`) e foi preciso declarar `types` no tsconfig. Pela regra definida, **fixei o TypeScript 5.9.3** (devDependency e `overrides` na raiz, para existir uma única versão no monorepo). Build, `tsc` e testes foram reexecutados com sucesso.

## 6. Spike do SSE e troca para npm workspaces (registro retroativo)
- **SSE:** o spike descrito na seção 4 foi feito com um endpoint `@Sse` no Nest e um route handler no Next sem buffer, medido com `curl -N` em dev e em produção com gzip. Será removido quando o SSE real da minuta existir.
- **npm workspaces:** o plano previa pnpm, mas o `pnpm` não está instalado na minha máquina. Troquei para npm workspaces para não adicionar uma ferramenta só para isso.

## 7. Núcleo determinístico (`apps/api/src/core`)
**Prompt:** seguir com o `core` em TypeScript puro: parsing de datas e textos jurídicos, linha do tempo/vigência, preço vigente na data de execução, saldo e reconciliação de faturas, com testes por tabela usando os textos reais do seed.
**Resultado:** 72 testes unitários. Datas ISO sem fuso, dinheiro em centavos inteiros, nenhuma importação de Nest ou Prisma.
**Bug encontrado pelos testes com o texto do seed:** o parser avaliava o encerramento antecipado frase a frase e gerava um falso alerta na frase "…até a data de corte poderão ser faturados…", que cita o corte sem repetir a data. Passou a avaliar o texto inteiro. A suspensão continua avaliada por frase, de propósito: uma frase que fala de suspensão sem datas é ambígua e vai para revisão humana.

## 8. Motor de regras extensível (regras gerais + 2 packs)
**Prompt:** implementar o motor com regras gerais e por categoria, usando o seed como oráculo: o conjunto exato de achados por contrato é verificado em teste de integração contra o banco.
**Resultado:** 7 regras gerais (`core/rules/general-rules.ts`), pack `LIMPEZA` (deflator de SLA) e pack `ENGENHARIA` (limite de aditivos). `TI_SERVICOS` roda só as regras gerais, o que demonstra que categoria nova não exige mudar o motor. Cada achado traz memória de cálculo passo a passo e o tópico da cláusula que o fundamenta.
**Correção feita após o teste falhar:** o impacto de `BALANCE_EXCEEDED` estava só com o excesso do primeiro lançamento que rompeu o teto e ignorava faturas posteriores. Passou a ser o excesso atual (consumido − teto), e a linha que rompeu o teto continua na memória de cálculo.
**Premissas que não estão no enunciado (vão para o DECISIONS.md):** tabela de deflator de SLA (≥96%: 3%; ≥93%: 7%; abaixo: 12%), limite de aditivos de 25% do teto inicial na engenharia, tolerância de 30 dias para fatura sem boletim, vínculo inferido de fatura sem referência (mesmo contrato, mesma quantidade, execução até a emissão), e os aditivos tratados como vigentes desde o início porque a origem não traz a data deles.

## 9. Avaliação do `dt_upload` como data de efeito dos aditivos
**Prompt:** avaliar usar o `dt_upload` do GED como data de efeito aproximada dos aditivos, em vez de vigentes desde o início, e documentar a limitação no DECISIONS.md.
**Avaliação (consulta ao seed):** no contrato 0101 o aditivo declara efeito retroativo a 01/09/2025, mas foi arquivado em 20/10/2025; no 0107 um único documento traz os dois aditivos; nenhum achado do seed mudaria. O `dt_upload` é data de arquivamento, não de efeito.
**Decisão:** manter os aditivos vigentes desde o início no cálculo. O `dt_upload` entra só como evidência na linha do tempo (documento ligado ao aditivo pelo valor). A limitação e a evolução possível estão no DECISIONS.md.

## 10. Passo 4: camada `audit`, ingestão idempotente e decisão com lock otimista
**Prompt:** implementar o schema `audit` e a ingestão por CLI, e fazer o lock otimista (`version`) e a restrição `unique` em `Decision` já com testes de concorrência.
**Resultado:**
- Schema `audit` com migration SQL aplicada pelo role `app`. Dinheiro em `Decimal(18,0)` de centavos, mapeado para `number` na borda (evita o limite de 32 bits do `Int`).
- Ingestão por contrato, em transação, com `pg_advisory_xact_lock` por contrato e upsert das exceções por `dedupeKey`. Decisões humanas nunca são sobrescritas. Exceção aberta cujo achado some vira `SUPERSEDED` e reabre se voltar.
- `DecisionService`: compare-and-swap `(status = OPEN, version)` em um único `UPDATE`, mais `UNIQUE(Decision.exceptionId)` como segunda barreira, tudo na mesma transação.
**Testes:** 20 decisões paralelas na mesma exceção (1 vence, 19 recebem `ALREADY_DECIDED`); dois atores com a mesma versão; versão antiga (`STALE_VERSION`); `UNIQUE` testado contornando o serviço; rollback do status quando o insert da decisão falha; 6 ingestões paralelas do mesmo contrato sem duplicar nem travar.
**Verificação dos testes (mutação):** removi o compare-and-swap do serviço e 2 testes de concorrência falharam; restaurei e voltaram a passar. O `UNIQUE` sozinho mantém uma decisão por exceção, mas só o lock otimista mantém `version` e estado coerentes.
**Problemas encontrados e ajustes manuais:**
- O `prisma migrate diff` gera `CREATE SCHEMA`, que o role `app` não pode executar (`permission denied for database`). Removi essa linha da migration: o schema é criado por `db/source/00_init.sql`.
- O `_prisma_migrations` fica no schema `audit` (`?schema=audit` na URL), porque o role `app` não escreve em `public`.
- **NestJS 12 é ESM puro e o Jest 30 não o carrega em CommonJS.** Compilar a API para ESM exigiria extensões `.js` em todos os imports e o modo experimental do Jest. Pela mesma regra do TypeScript, **fixei o NestJS 11.2.14 (CJS)**, com CLI 11.0.24, e a suíte inteira voltou a passar.

## 11. Passo 5: auth, RBAC/ABAC e BFF com isolamento regional
**Prompt:** implementar JWT, Guards RBAC com CASL e os endpoints do BFF; garantir que o escopo regional está na própria query e que os testes de isolamento cobrem todas as rotas (listagem, detalhe, linha do tempo, decisão e `/ask`) com 404 para outra regional e 403 para papel insuficiente.
**Resultado:**
- Rotas: `POST /auth/login`, `GET /auth/me`, `GET /exceptions`, `GET /exceptions/:id`, `POST /exceptions/:id/decision`, `GET /contracts/:code/timeline`, `POST /contracts/:code/ask`, `GET /health`.
- **Escopo na query:** `tenantWhere(user)` é espalhado no `where` de toda consulta de dados de tenant. O CASL (RBAC por papel + condição ABAC de regional) é a segunda barreira: checa o papel antes do handler (403) e o objeto depois da busca (404).
- **Contrato de erros:** 401 sem token; 403 quando o papel não pode executar a operação, independente do recurso (por isso não vaza nada); 404 para recurso inexistente ou de outra regional, com corpo idêntico; 409/422 para regras de domínio.
- Papéis: auditor regional lê, rejeita e pergunta; gestor regional também aprova; corporativo lê e pergunta em todas as regionais, mas não decide.
**Testes (35 de HTTP, banco real):** cada uma das 5 rotas é exercitada com sem token (401), papel desconhecido com token válido (403, negado por padrão), outra regional (404 idêntico a "não existe"), papel insuficiente (403) e regional correta (200). Fixtures próprias criadas e removidas no teste, sem tocar nos dados da demonstração. Inclui 10 requisições de decisão paralelas (1 vence, 9 recebem 409), tentativa de ampliar o escopo pela query string (`?regional=` é rejeitado), usuário regional sem regional (não vê nada) e *spies* provando que `regional` vai no `where` enviado ao Prisma.
**Verificação por mutação:** desliguei o `tenantWhere` e 7 testes falharam; restaurei e os 36 voltaram a passar. Observação: com o escopo desligado, o detalhe e a linha do tempo ainda respondem 404 por causa da checagem de objeto do CASL, o que confirma as duas barreiras independentes.
**Dependências novas (justificativa):** `@nestjs/jwt` (JWT), `@casl/ability` (RBAC/ABAC pedido no enunciado), `class-validator` e `class-transformer` (validação de DTO, rejeitando campos desconhecidos), `@nestjs/swagger` (OpenAPI) e `supertest` (testes HTTP). Hash de senha usa `scrypt` da biblioteca padrão do Node, sem dependência.
**Problemas encontrados e ajustes manuais:**
- `process.loadEnvFile` não existe no `process` do Jest e o erro era engolido; troquei por um leitor de `.env` de 15 linhas.
- `tsconfig` com `incremental` fazia o `nest build` apagar o `dist` sem reemitir arquivos; removi `incremental`.
- Depois de várias reinstalações o npm deixou `@nestjs/platform-express` fora do `node_modules` da raiz e o Nest não o achava; resolvi com instalação limpa.
- Parâmetro com valor padrão no construtor do `AuditDb` foi tratado como dependência injetável; removido.
- Erros de teste meus corrigidos: linhas de `it.each` com tamanhos diferentes (o Jest passou `done` como terceiro argumento), e-mail de fixture com maiúsculas contra login que normaliza para minúsculas, e um teste de vazamento que ecoava o segredo na própria pergunta.

## 12. Passo 6: pipeline de IA (minuta em streaming, Q&A, resiliência)
**Prompt:** implementar o pipeline de IA garantindo que (1) a falha do provedor nunca bloqueia nem derruba os dados financeiros, com teste, e o fallback aparece marcado como "gerado sem IA"; (2) nenhuma chave real entra no repositório, só placeholder no `.env.example`, com o `.env` no `.gitignore`.
**Resultado:**
- `GEMINI_MODE=mock|real`. O mock é determinístico, simula ~5,5 s de latência em chunks e injeta falhas (`GEMINI_MOCK_FAILURE=error|timeout|midstream`). O real é um adaptador sobre a API REST de streaming do Gemini com `fetch`, sem SDK. A chave vai em header e nunca em URL, log ou mensagem de erro.
- `AiGateway` é a única porta para a IA: timeout do primeiro chunk e total, retry com backoff exponencial, circuit breaker e logs estruturados sem prompt nem chave. Falha no meio do stream emite `reset` para o cliente descartar o texto parcial.
- `GET /exceptions/:id/draft/stream` (SSE): sempre termina em `done`, com `READY` (IA) ou `FALLBACK` (modelo determinístico com cabeçalho "GERADO SEM IA"). Falha da IA nunca vira erro HTTP. `GET .../draft` devolve a última minuta; `POST .../draft/approve` só para gestor, registra o texto final (editado ou não) e não envia nada.
- Prompts montados só com fatos determinísticos entre `<fatos>`, instruindo o modelo a tratar o conteúdo como dado (texto do GED pode conter instruções) e a nunca refazer cálculos. Cada minuta guarda o hash do prompt e o modelo.
**Testes (requisito 1):** 8 formas de falha (exceção do provedor, queda no meio do stream, provedor que nunca responde, HTTP 500, HTTP 401, erro de rede, sem chave, resposta inválida), cada uma verificando que: a rota de dados devolve exatamente o mesmo conteúdo antes e depois; o stream termina com `fallback` + `done` (`FALLBACK`, `generatedByAi: false`, label "Gerado sem IA"); a minuta é gravada como `FALLBACK`; o Q&A responde 503 (nunca 500); listagem, linha do tempo e `/health` seguem normais. Também: enquanto o provedor trava até o timeout, a rota de dados responde em menos de 500 ms com o stream ainda pendente; o mock de 5,5 s fecha o stream entre 5 e 8 s com mais de 10 chunks e a rota de dados responde na hora; após 3 falhas o circuito abre e o provedor deixa de ser chamado, mas todo stream ainda termina em `FALLBACK`.
**Verificação por mutação:** fiz o serviço relançar o erro da IA e 19 testes falharam; restaurei e os 34 do arquivo voltaram a passar. (A primeira tentativa de mutação nem compilou, "0 testes", então refiz com uma que compila.)
**Segurança de chaves (requisito 2):** `.env` e variantes, `*.pem`, `*.key` e credenciais no `.gitignore`; `GEMINI_API_KEY=` vazio no `.env.example`; teste de higiene que lê o git (só o `.env.example` é rastreado, nenhum arquivo rastreado contém padrão de chave real, o scanner falha de verdade se eu rastrear uma chave de mentira, o que verifiquei). Auditei também o histórico do git: nada. Em produção a API se recusa a subir com `JWT_SECRET` ausente ou placeholder, e `GEMINI_MODE`/`GEMINI_MOCK_FAILURE` inválidos falham no boot.
**Bugs encontrados e ajustes:**
- O cache de minutas reaproveitava texto gerado pelo **mock** quando a API rodava em modo `real`, porque só considerava os fatos. Achei no teste de fumaça com servidor real. Passou a considerar também o modelo, com teste de regressão.
- A fixture compartilhada do teste de circuito já tinha minuta em cache, o que escondia o teste; passou a usar exceção nova.
- Helper de teste com valor padrão que anulava o caso "sem chave".
**Verificado depois, com chave real (a cargo da usuária, só no `.env` local):** o adaptador funcionou contra a API real (minuta em 25 chunks, `READY`; Q&A fundamentado na cláusula). Antes disso a chamada falhava com HTTP 404 e o fallback "Gerado sem IA" entrou sozinho, exatamente como projetado: o Google tinha desativado o `gemini-2.5-flash` para contas novas. Troquei o padrão para `gemini-3.5-flash-lite` (confirmado por listagem de modelos e chamada direta). O log do gateway agora registra o motivo seguro (`Gemini HTTP 404`), porque só o nome da classe de erro não permitia diagnosticar. Também tornei os testes herméticos: o `.env` da usuária passou a ter `GEMINI_MODE=real` e isso quebrou 4 testes que esperavam o mock; o setup do Jest agora força `mock` e zera a chave.

## 13. Passo 7 (Swagger) e início do passo 8 (cockpit)
**Prompt:** fechar o Swagger rapidamente, com teste de 401/403/404, e ir direto ao cockpit: primeiro a lista de exceções e o workspace (linha do tempo, 3 colunas e streaming da minuta); polimento visual por último.
**Swagger:** `openapi.spec.ts` gera o documento da aplicação e falha se uma rota nova não tiver: resumo e tag, Bearer, 401 (rotas protegidas), 403 (rotas com checagem de papel), 404 (rotas por id/código), 409/422/503 nos casos de domínio, schema de resposta (SSE declara `text/event-stream`) e exemplos nos campos de entrada. Achou 2 lacunas reais de documentação (SSE sem content type; campos sem exemplo). O plugin do Nest não extrai `@example` quando o comentário não tem descrição; no `AskDto` usei `@ApiProperty` explícito.
**Cockpit (Next 16, App Router, sem dependências novas):** login por server action com JWT em cookie httpOnly; um proxy BFF (`/api/bff/*`) injeta o Bearer e repassa o corpo sem buffer, o que faz o SSE funcionar (o `EventSource` não envia header). Lista com filtros e paginação; workspace com linha do tempo no topo (barras posicionadas por data, vigentes na competência destacadas, linha tracejada na competência = data de execução da medição), três colunas (memória de cálculo e saldo | cláusula literal | minuta) e decisão com rejeição estruturada (motivo, regra contestada, comentário obrigatório para OTHER, versão otimista enviada).
**Isolamento da IA na tela:** dados financeiros, linha do tempo e cláusula são renderizados no servidor antes da minuta; a minuta é um componente de cliente que abre o SSE sozinho. Falha de conexão mostra aviso local com "Tentar de novo" sem afetar o resto.
**Verificado no navegador (build de produção):** login; lista com os 7 itens da SUL; workspace; streaming real pelo proxy (texto cresce de 309 a 1.167 caracteres em ~5 s); com `GEMINI_MOCK_FAILURE=error` a minuta vira o modelo com selo "Gerado sem IA" e as demais colunas seguem intactas.
**Descobertas no caminho:** o `.env` da usuária passou a ter `GEMINI_MODE=real`, o que quebrou 4 testes que assumiam mock; o setup do Jest agora força mock. Com a chave real, o `gemini-2.5-flash` retornou 404 (desativado para contas novas); o padrão virou `gemini-3.5-flash-lite`, validado de ponta a ponta.
**Ainda falta no cockpit:** página do contrato com Q&A, testes automatizados do front, polimento visual, Dockerfiles.

## 14. Passos 8–9: página do contrato, Playwright, Docker e documentos finais
**Prompt:** (1) página do contrato com linha do tempo e Q&A; (2) teste Playwright do fluxo de decisão (login, abrir exceção, rejeitar com motivo, aprovar como gestor, ver 409 ao repetir) sem sujar os dados de demonstração; (3) Dockerfiles e compose completo, de modo que `docker compose up` suba tudo já com a ingestão feita; (4) revisão final do README e do DECISIONS.md (máx. 2 páginas).
**Resultado:**
- `/contracts/[code]`: linha do tempo com seletor de competência e chat de Q&A (resposta de IA com selo, cláusulas consultadas literais, 503 mostrado como aviso local).
- Playwright (4 testes, ~8 s): o banco é **clonado** para `auditor_e2e` (pg_dump), com API (:3101) e web (:3211) próprios; o clone é apagado no fim. Conferi depois: 0 decisões e nenhum banco extra no ambiente de demonstração. Usa o Chrome instalado (sem baixar navegador). O 409 é provado de dois jeitos: página "velha" clicando em Aprovar após outra pessoa decidir, e POST direto no BFF.
- Docker: Dockerfiles de API e web (Next `standalone`), compose `db → init (migrate + ingest) → api → web`. Validado do zero em um projeto compose separado (portas e volume próprios): 7 exceções para a SUL, `/docs` no ar e login no cockpit dentro do container.
**Bugs que o teste do zero pegou:**
- O `.env.example` trazia `JWT_SECRET=change-me…`; copiado para `.env`, o compose o repassava e a trava de produção (correta) barrava a API. Passou a ser vazio.
- O CLI de ingestão usava `AUDIT_TODAY ?? hoje`: com a variável vazia (compose) a data virava string vazia, e o resultado mudava (13 achados em vez de 14). Agora usa a config central, que trata vazio.
- No Playwright: a ordem (servidores sobem antes do `globalSetup`, então a criação do clone foi para o comando de início da API); seletores ambíguos (`getByLabel` pegando o `aria-label` da seção; `role=alert` pegando o anunciador de rotas do Next); e uma expectativa minha errada sobre o texto da cláusula (os dados estavam certos).
**Documentos:** README reescrito por completo (o que resolve, arquitetura, pastas, Docker, seed com `down -v`, testes, variáveis, usuários). DECISIONS.md reduzido a ~800 palavras para caber em 2 páginas.
