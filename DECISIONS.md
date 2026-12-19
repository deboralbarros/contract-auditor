# DECISIONS.md

## 1. Arquitetura
Núcleo determinístico em TypeScript puro (`core/`), serviços Nest finos e um BFF único para o cockpit Next.js. A IA fica fora do caminho dos números: só redige texto sobre fatos já calculados. Dinheiro em centavos inteiros; datas `YYYY-MM-DD`, sem fuso.

## 2. Premissas fora do enunciado
Isoladas em `core/rules` (packs por categoria), trocáveis sem mexer no motor.
- Deflator de SLA da Limpeza, meta 98%: ≥96% desconta 3%, ≥93% 7%, abaixo 12%.
- Deflator de SLA de TI, meta 98%: ≥96% desconta 2%, ≥93% 5%, abaixo 10%.
- Tolerância de preço só em TI: até R$ 0,01 por unidade não gera exceção (nas demais, nenhuma).
- Aditivos de Engenharia: limite de 25% do teto inicial.
- Fatura sem boletim: tolerância de 30 dias após a emissão.
- Fatura sem `id_boletim_ref`: liga por contrato, mesma quantidade e execução ≤ emissão.
- Suspensão não estende a vigência e invalida execução dentro do período.
- Texto jurídico ambíguo nunca é interpretado por IA: gera alerta `MANUAL_REVIEW_REQUIRED`.

## 3. Origem em SQL puro, não em schema Prisma
As tabelas de origem simulam sistemas legados; modelá-las com `prisma migrate` diria que o app é dono delas. O role `app` só tem `SELECT` em `src`, então a somente leitura é imposta pelo banco, não por convenção. O Prisma apenas introspecta (`db pull`) para gerar os tipos; o modelo próprio (`audit`) é outro schema, com migrações.

## 4. Limitações conhecidas
- **Data de efeito dos aditivos.** A origem guarda os aditivos financeiros sem data. Quando o texto do aditivo a declara ("com efeitos retroativos a…", "a partir de…"), o parser a usa e o saldo respeita o teto vigente em cada lançamento. Quando o texto não informa (hoje `CT-2024-0106` e `0107`), o aditivo vale desde o início e aparece como "data de efeito não informada, requer revisão humana"; só nesse caso, faturamento acima do teto antes da formalização não é detectado. Data inválida, conflitante ou anterior ao contrato não é presumida, e o `dt_upload` do GED nunca é data de efeito.
- **Latência da IA.** A simulação de 5 a 6 s existe só no modo mock; no real vale a latência verdadeira do provedor, e os dados financeiros não esperam a IA em nenhum dos dois.

## 5. Concorrência
Lock otimista (`UPDATE … WHERE status='OPEN' AND version=?`; quem perde recebe 409) e `UNIQUE(Decision.exceptionId)` no banco, na mesma transação do log de auditoria. A ingestão usa advisory lock por contrato e upsert por `dedupeKey`: rodar duas vezes não duplica nem sobrescreve decisão humana.

## 6. Isolamento entre regionais
O escopo (`tenantWhere`) entra na query de toda consulta, então linhas de outra regional nem saem do banco; sem regional cadastrada, não vê nada. CASL decide o papel antes do handler e confere a regional do objeto depois. Inexistente e de outra regional dão o mesmo 404; 403 só por papel, decidido antes de consultar o recurso (a validação do corpo vem antes e responde 400 para qualquer papel).

## 7. IA: governança e resiliência
- A minuta só vale após aprovação de um gestor, que pode editá-la; aprovar apenas registra, nada é enviado.
- Falha de IA nunca atinge os dados: a minuta roda em componente próprio e o SSE sempre termina em `done`, com o modelo determinístico rotulado "Gerado sem IA" em timeout, erro, circuito aberto ou resposta inválida. O Q&A, sem substituto seguro, responde 503.
- Gateway com timeouts, retry só em erro recuperável e circuit breaker. O texto do GED entra no prompt como dado. Sem SDK (`fetch` direto); modelo padrão `gemini-3.5-flash-lite`, pois o `gemini-2.5-flash` estava desativado para contas novas.
- A chave só vive no `.env` local; um teste barra padrões de chave em arquivos rastreados.

## 8. Stack e o que ficou de fora
Versões fixadas porque o TS 6 não inclui `@types/node`, o Nest 12 é ESM puro e o Prisma `latest` é um RC. O SSE passa por proxy do Next, que injeta o Bearer a partir do cookie httpOnly, pois o `EventSource` não envia cabeçalho. Fora da v1: razão persistido, endpoint de ingestão (é CLI, rodada pelo `init` do compose), Redis e packs além das três categorias do seed.
