# PROMPTS.md

Resumo dos principais prompts dados à IA (Claude Code) e dos ajustes manuais feitos por mim (Débora) ao longo do desenvolvimento. O código foi escrito pela IA sob esses prompts; as decisões marcadas como **ajuste manual** foram minhas. Cada etapa terminou com testes e commits pequenos.

## 1. Prompts principais

| # | Prompt (resumo) | Resultado |
|---|---|---|
| 1 | Trilha B: BFF NestJS multi-tenant + cockpit Next.js + DECISIONS/PROMPTS/README. **Planejar antes de codar e esperar aprovação.** Cálculos 100% determinísticos e sem IA; a IA só gera minuta e responde Q&A, com aprovação humana; núcleo em TypeScript puro; código em inglês, interface e documentos em pt-BR; commits pequenos; `GEMINI_MODE=mock\|real`. | Plano com arquitetura, modelo de dados, armadilhas das tabelas de origem, motor de regras, telas e ordem de execução. |
| 2 | Começar pelo seed realista com os textos jurídicos. | 12 contratos (cada um com um caso de borda) e 18 anexos do GED com cláusulas literais. |
| 3 | Núcleo determinístico: datas e texto jurídico, linha do tempo, preço vigente na data de execução, saldo, reconciliação; testes por tabela com os textos do seed. | `core/` sem Nest nem Prisma; motor com 7 regras gerais e 2 packs (`LIMPEZA`, `ENGENHARIA`). O seed é o oráculo dos testes. |
| 4 | Schema `audit`, ingestão por CLI, lock otimista e `UNIQUE` em `Decision` **com testes de concorrência**. | Ingestão idempotente (advisory lock por contrato); decisão com compare-and-swap + `UNIQUE`; 20 decisões paralelas, 1 vence. |
| 5 | JWT, RBAC/ABAC com CASL; escopo regional **na própria query**; isolamento testado em todas as rotas (404 para outra regional, 403 para papel insuficiente). | `tenantWhere` em toda consulta, CASL como segunda barreira, testes HTTP com banco real. |
| 6 | Pipeline de IA: (1) falha do provedor nunca derruba os dados financeiros, com teste, e o fallback aparece como "Gerado sem IA"; (2) nenhuma chave real no repositório. | Gateway (timeouts, retry, circuit breaker), SSE que sempre termina em `done`, fallback determinístico, 8 modos de falha testados, teste de higiene de segredos. |
| 7 | Swagger completo com teste de 401/403/404; depois cockpit: lista e workspace (linha do tempo, 3 colunas, minuta em streaming). | Teste que gera o OpenAPI e falha se uma rota ficar sem auth/erros/exemplos; cockpit com proxy BFF que injeta o Bearer e repassa o SSE sem buffer. |
| 8 | Página do contrato (timeline + Q&A); Playwright do fluxo de decisão **sem sujar a demonstração**; Dockerfiles e compose que sobem tudo com a ingestão feita; revisão final dos documentos. | e2e com Playwright em banco clonado; `docker compose up` (db → init → api → web); README e DECISIONS finais. |
| 9 | Polimento visual curto (lista, workspace, estados de erro e carregamento), justificativa do SQL de origem e este resumo. | Skeletons, tela de erro e de "não encontrado", ajustes de CSS; seção 3 do DECISIONS. |

## 2. Ajustes manuais meus

- **Dinheiro** em centavos (`number`/Decimal), não `BigInt`, por causa da serialização JSON.
- **Cortes da v1:** `LedgerEntry` persistido, endpoint de ingestão e gerador de contratos extras; 2 packs de categoria em vez de 3.
- **Validar o SSE pelo proxy do Next logo no início** (spike medido com `curl -N` em dev e produção; depois removido).
- **Regras fora do enunciado viram premissas** no DECISIONS (deflator de SLA, limite de aditivos, tolerância de 30 dias).
- **SQL de origem mantido, tipos via `prisma db pull`** (sem `$queryRaw`); README avisa que mudar o seed exige `docker compose down -v`.
- **Regra "se o TypeScript 6 der atrito, fixe o 5.x":** deu (sumiu o `@types/node` implícito), fixei o 5.9.3. Pelo mesmo critério fixei o NestJS 11 (o 12 é ESM puro e o Jest 30 não o carrega) e o Prisma 7.10 (o `latest` era um RC).
- **`dt_upload` como data de efeito dos aditivos:** pedi a avaliação; os dados do seed mostraram que é data de arquivamento (aditivo retroativo arquivado semanas depois), então mantive "vigente desde o início" e documentei a limitação.
- **Portas** `DB_PORT=5440` e `WEB_PORT=3210` (as padrão estavam ocupadas na minha máquina); **npm workspaces** no lugar de pnpm (não instalado).
- **Gemini real:** forneci a chave só no `.env` local. Isso revelou que o `gemini-2.5-flash` estava desativado para contas novas; o padrão virou `gemini-3.5-flash-lite`.

## 3. Onde a IA errou ou eu corrigi o rumo

- **Parser jurídico:** o teste com o texto do seed pegou um falso alerta de rescisão (frase que citava a data de corte sem repeti-la). Passou a avaliar o texto inteiro.
- **`BALANCE_EXCEEDED`** reportava só o excesso do primeiro lançamento; passou a ser o excesso atual.
- **Verificação por mutação:** desliguei de propósito o compare-and-swap (testes falharam), o `tenantWhere` (falharam) e o fallback da IA (falharam). Uma mutação inicial nem compilou (nenhum teste executado) e foi refeita: teste que não compila não prova nada.
- **Cache de minuta** servia texto do mock em modo real; passou a considerar o modelo (achado em teste de fumaça).
- **Testes herméticos:** meu `.env` com `GEMINI_MODE=real` quebrou testes; o setup do Jest agora força o mock e zera a chave.
- **Subir do zero no Docker** pegou dois bugs que nenhum teste pegava: `JWT_SECRET=change-me` no `.env.example` barrado pela trava de produção, e `AUDIT_TODAY` vazio virando data vazia no CLI (13 achados em vez de 14).
- **Diagnóstico por evidência:** com a chave real, o 404 só foi entendido depois de listar os modelos e chamar o endpoint direto; o log passou a registrar o motivo seguro da falha.
- **Sessão de um banco recriado:** ao rejeitar uma exceção no meu Docker apareceu "Internal server error". O log mostrou violação de chave estrangeira (`Decision_decidedById_fkey`): o JWT de 8 h era de um usuário que deixou de existir quando o banco foi recriado, e a API confiava no token. O guard agora lê o usuário no banco a cada requisição (401 se não existe; papel e regional vêm do banco, então mudança de papel vale na hora). Testes novos, que falham com o guard antigo, mais um do Playwright e um unitário de "nega por padrão". O front manda para o login em qualquer 401.
- **Texto da minuta:** o Gemini respondeu em markdown e a tela mostrava `**`; o prompt agora pede texto simples (com teste).

## 4. O que não foi verificado

A stack do Docker foi validada do zero em modo mock, e o Gemini real foi validado também dentro do Docker. O Playwright depende do Google Chrome instalado. A largura estreita foi conferida só visualmente.

## Redesign visual do front

- **Pedido:** redesign completo de `apps/web` com tom de ferramenta corporativa de auditoria, só apresentação (CSS, layout, componentes visuais), sem tocar em lógica, rotas, BFF, cálculos ou RBAC.
- **Resultado:** tokens CSS (cor, espaço, raio, sombra) em `app/styles/base.css`, um arquivo de estilos por tela (login, fila, workspace, linha do tempo, contrato), barra superior fixa, severidade e status com símbolo e rótulo (não só cor), selo "IA" nas respostas e "Gerado sem IA" destacado na minuta de fallback.
- **Login:** painel dividido, sem credenciais, dicas ou e-mail de exemplo na tela; botão mostrar/ocultar senha, erro genérico e estado de carregamento. Os usuários de teste ficam só no README.
- **Dependências:** nenhuma nova. Fonte do sistema e símbolos Unicode, sem biblioteca de ícones.
- **Ajuste manual necessário:** um único seletor do Playwright (`getByLabel('Senha', { exact: true })`), porque o botão "Mostrar senha" também casava com "Senha". Nenhuma asserção foi alterada.
- **Não verificado:** largura estreita real (a janela do navegador de automação não encolheu); apenas as regras `@media` foram escritas e revisadas.

## Componente Select próprio

- **Pedido:** trocar os `<select>` nativos por um Select estilizado, só apresentação, acessível por teclado.
- **Decisão:** implementado à mão em `components/Select.tsx` (padrão ARIA combobox + listbox, `aria-activedescendant`, busca por letra, abre para cima quando falta espaço). Nenhuma biblioteca nova, por isso não há justificativa de dependência.
- **Campo em formulário GET:** o filtro da fila continua sendo um `<form method="get">`; o Select envia o valor por um `<input type="hidden">`.
- **Ajuste nos testes:** `selectOption` virou clique no combobox e depois na opção; mais um teste novo do Select (mouse, teclado, Esc, clique fora, envio do filtro).
- **Fora do escopo:** o seletor de competência é um `<input type="date">`, não um select, e foi mantido.

## Data de efeito dos aditivos

- **Pedido:** ler a data de efeito escrita no texto do aditivo, sem inventar datas; sem data, manter o comportamento e marcar para revisão humana.
- **Resultado:** `core/parsing/addendum-dates.ts` (frases fixas, data estrita, conflito ou data inválida não presumem nada), teto por data no saldo, evento da linha do tempo com `STATED_IN_TEXT` ou `ASSUMED_FROM_START` e selo "revisão humana" no front.
- **Achado importante:** o aditivo do `CT-2024-0101` traz a data (01/09/2025), mas é um reajuste de **preço**, não um aditivo de valor; ele já gerava a versão de preço correta. Por isso o teste do 0101 verifica a leitura da data no texto real, e o efeito sobre o saldo é provado com dados sintéticos. Os aditivos de valor do seed (0106 e 0107) não trazem data.
- **Não verificado:** textos reais fora do seed; novas redações de data só serão reconhecidas se alguém acrescentar a frase.

## Pack TI_SERVICOS

- **Pedido:** terceiro pack de categoria no mesmo padrão de LIMPEZA e ENGENHARIA, sem tocar no motor nem no seed: SLA de TI com deflator próprio (≥96%: 2%, ≥93%: 5%, abaixo: 10%) e tolerância de R$ 0,01 por unidade no preço. Ambas são premissas.
- **Decisão:** a regra de SLA foi movida para um arquivo compartilhado (`packs/sla-deflator.rule.ts`) e a tabela de deflatores é configuração do pack; a tolerância é uma chave de configuração (`priceToleranceCentsPerUnit`, padrão 0) lida pela regra geral de preço, então só TI a relaxa.
- **Ajuste em teste existente:** um teste de extensibilidade usava `TI_SERVICOS` como "categoria sem pack"; passou a usar uma categoria inexistente, mantendo a intenção. É a única asserção antiga alterada, porque deixou de ser verdadeira por definição.
- **Verificação:** testes sintéticos por faixa (inclusive nas bordas), tolerância de 1 e 2 centavos e categorias que não podem ser afetadas; o teste do seed confirma que os achados não mudaram.

## Textos em pt-BR, moeda e categoria centralizadas

- **Pedido:** nada em inglês nem sem formatação na tela (achado de revisão manual, minuta, memória de cálculo), moeda e rótulo de categoria em um só helper.
- **Resultado:** `core/format/labels.ts` concentra `formatBrl` e `categoryLabel`; mensagens de dados inválidos, suspensão/encerramento não interpretáveis e anomalias de preço agora saem em pt-BR (com datas DD/MM/AAAA); a minuta e o prompt usam "R$ 12.500,00" e "TI / Serviços"; os códigos de regra continuam em inglês.
- **Guarda:** um teste percorre todos os contratos do seed e falha se uma minuta (com e sem IA), um prompt, um achado ou um evento da linha do tempo trouxer "centavos", código de categoria cru ou palavras em inglês conhecidas; outro garante que o mapa de categorias do front e o da API são idênticos. A guarda foi validada por mutação (categoria crua na minuta faz o teste falhar).
- **Efeito colateral:** a chave de deduplicação dos achados de dado inválido inclui a mensagem; ao reingerir, os achados antigos em inglês são substituídos pelos novos em pt-BR.
- **Não verificado:** o texto que o Gemini real devolve (o prompt agora traz o valor já formatado, mas o modelo pode reescrever).

## Mensagem do 400, testes de componente e portas

- **Mensagem de erro da decisão:** o 400 de corpo inválido agora explica em pt-BR ("O campo "outcome" é obrigatório e deve ser "APPROVED" ou "REJECTED""; campo desconhecido: "O campo "X" não é aceito nesta operação"). O nome antigo não é alias. Mesmo status e mesmo formato (`message: string[]`); só o texto mudou, por uma fábrica de erros do `ValidationPipe`. Testado em HTTP, inclusive que nada é gravado.
- **Testes de componente:** Select, modal de rejeição e linha do tempo, sem alterar os componentes. O teste da versão enviada foi validado por mutação (trocar `expectedVersion` o faz falhar). `npm test` na raiz roda a API e os componentes.
- **Dependências de desenvolvimento (só em `apps/web`):** `vitest` (executor rápido com ESM/TS sem configuração extra), `jsdom` (DOM simulado), `@testing-library/react` e `user-event` (interação como a pessoa usa, por papéis e rótulos), `@testing-library/jest-dom` (asserções de acessibilidade legíveis).
- **Portas:** `WEB_PORT` entrou no `.env.example`; README e `.env.example` explicam como trocar as três portas.

## Mensagens de erro da API em pt-BR

- **Pedido:** todo `message` de 4xx/5xx em pt-BR, códigos (`ALREADY_DECIDED`, `STALE_VERSION`) e nomes de campo em inglês, textos em um único módulo, sem mudar status, códigos nem comportamento.
- **Resultado:** `common/error-messages.ts` guarda as mensagens (`ERR`), traduz as regras do class-validator por tipo de regra (UUID, inteiro, mínimo, tamanho, enum, campo desconhecido) e documenta o corpo de erro no Swagger (`ErrorBodyDto`). O filtro de exceções virou o ponto único: erros de domínio mantêm 404/409/422, erros do framework (rota inexistente, frases padrão) ganham mensagem em pt-BR e qualquer falha inesperada vira um 500 genérico, sem vazar detalhes (o detalhe vai para o log).
- **Teste:** percorre os cenários conhecidos (decisão sem motivo, OTHER sem comentário, aprovação com motivo, versão antiga, decisão repetida, sem token, token inválido, senha errada, papel insuficiente, outra regional, contrato e rota inexistentes, JSON malformado, corpo, id, query e data inválidos, 500 simulado) e falha se a mensagem tiver palavras em inglês, ignorando o que está entre aspas (nomes de campo e códigos). Validado por mutação (voltar uma mensagem ao inglês faz o teste falhar).
- **Fora do escopo:** mensagens internas de logs e de exceções que nunca chegam ao cliente continuam em inglês.

## Correções de bugs encontrados em uso real

Sete correções, cada uma em um commit pequeno com teste de regressão (confirmado que o teste falha sem a correção nos casos 3 e 5). Nenhuma regra de negócio mudou e o seed continua gerando as mesmas exceções.

1. **Status em inglês na linha do tempo:** o tipo de status passou a vir de uma lista única no backend (`EXECUTION_STATUSES`); o front tem um `Record` completo (o compilador exige todos os valores) e um teste de paridade lê o mapa do front e falha se faltar rótulo ou sobrar um valor que a API não devolve.
2. **"Teto inicial":** o cabeçalho do contrato (`ContractSummary`) mostra o teto inicial real (efetivo menos aditivos), os aditivos e o teto vigente na competência. Teste com os valores do CT-2024-0106.
3. **Q&A sem a cláusula do aditivo:** a pontuação passou a considerar o tipo e o nome do documento (só para ordenar, nunca para criar candidato) e a reduzir a pontuação de preâmbulos sem valor nem data. O `k` continua 3, e perguntas sem relação continuam sem trecho (anti-alucinação). Teste sintético e teste sobre o seed.
4. **"Gerar de novo":** `?force=true` no stream da minuta ignora o reaproveitamento, cria uma nova minuta e mantém as anteriores; sem o parâmetro nada muda. Documentado no Swagger, validado (`true|false`), coberto por teste HTTP e por teste de componente. A aprovação humana continua obrigatória.
5. **Teto histórico (`?at=`):** `timeline()` reconstrói os aditivos a partir dos eventos gravados (data declarada ou "do início, com revisão") e os repassa a `stateAt()`. Testado com dados sintéticos antes e depois da data de efeito.
6. **Vigência original após o corte:** o prazo original e as prorrogações terminam na data de corte de encerramento (função pura `clipTermToCutoff`), então a barra não fica azul depois dela. Testado em competências antes e depois do corte.
7. **Legenda:** "(linha tracejada)" virou "(linha escura)", que é como a linha é desenhada.

Fora de escopo: dados já gravados não foram reprocessados; as correções 5 e 6 são calculadas na leitura.

## Três ajustes de interface

1. **Tipo de documento em pt-BR:** `clause.documentType` aparecia cru (`ORDEM_SUSPENSAO`). O front tem um `Record` completo dos tipos do GED (`DOCUMENT_TYPE`), então um tipo faltando não compila; um tipo desconhecido é mostrado humanizado, nunca como código. A lista de tipos vive no backend (`core/parsing/document-types.ts`) e um teste de paridade falha se faltar ou sobrar rótulo e confere que todo tipo do GED de demonstração está na lista. As fontes do Q&A só trazem o nome do arquivo (a API não devolve o tipo ali, e o contrato de API não foi alterado), então o mapa hoje só é usado no workspace da exceção.
2. **Login:** o e-mail passou a ser controlado, então sobrevive ao reset do formulário que o React 19 faz depois do `action`; só a senha é limpa e o foco volta a ela. Teste de componente (falha com a versão anterior).
3. **Ícone:** `app/icon.svg`, um "A" branco no azul-marinho da marca, igual ao do login; o Next o serve e elimina o 404 de `/favicon.ico`.
