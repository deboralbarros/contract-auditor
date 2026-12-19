-- Source systems (ERP/SAP, field measurement, GED). Immutable, read-only for the application.
-- Dates in tb_contratos_mestre are free text 'DD/MM/YYYY' on purpose (source trap).

CREATE TABLE src.tb_contratos_mestre (
  cd_contrato         varchar(20) PRIMARY KEY,
  cd_categoria        varchar(30) NOT NULL,
  cd_regional         varchar(20) NOT NULL,
  dt_inicio_orig      text NOT NULL,
  dt_fim_orig         text NOT NULL,
  dt_prorrogacao_fim  text,
  vl_teto_inicial     numeric(14,2) NOT NULL,
  vl_aditivo_1        numeric(14,2),
  vl_aditivo_2        numeric(14,2),
  vl_saldo_calculado  numeric(14,2),      -- initial consolidated balance only, never updated
  ds_obs_juridica     text                -- free text: suspension clauses, termination cut-off dates
);

CREATE TABLE src.tb_itens_lpu_origem (
  id_seq              serial PRIMARY KEY,
  cd_contrato         varchar(20) NOT NULL,   -- no formal FK (source trap)
  cd_item_servico     varchar(20) NOT NULL,
  vl_unitario         numeric(14,2) NOT NULL,
  dt_inicio_vigencia  date NOT NULL,
  dt_fim_vigencia     date,                   -- may stay NULL after a newer price is added
  nr_aditivo_origem   integer NOT NULL DEFAULT 0
);

CREATE TABLE src.tb_medicoes_campo (
  id_boletim          integer PRIMARY KEY,
  cd_contrato         varchar(20) NOT NULL,
  cd_item_servico     varchar(20) NOT NULL,
  dt_execucao_servico date NOT NULL,          -- competence date (what matters for pricing/validity)
  dt_aprovacao_campo  date NOT NULL,          -- operational approval date (NOT the competence)
  qtd_medida          numeric(14,2) NOT NULL,
  pct_sla_atingido    numeric(5,2) NOT NULL   -- raw SLA, no deflators applied (target 98%)
);

CREATE TABLE src.tb_faturas_sap (
  id_linha            serial PRIMARY KEY,     -- technical key; nr_doc_miro repeats across lines
  nr_doc_miro         varchar(20) NOT NULL,
  cd_contrato         varchar(20) NOT NULL,
  id_boletim_ref      integer,                -- NULL when the invoice precedes the field bulletin
  tp_movimento        varchar(10) NOT NULL CHECK (tp_movimento IN ('FATURA','ESTORNO')),
  dt_emissao_nf       date NOT NULL,
  qtd_faturada        numeric(14,2) NOT NULL,
  vl_unitario_cobrado numeric(14,2) NOT NULL,
  vl_total_movimento  numeric(14,2) NOT NULL  -- ESTORNO is stored as a POSITIVE absolute value
);

CREATE TABLE src.tb_anexos_ged (
  id_anexo               serial PRIMARY KEY,
  cd_contrato            varchar(20) NOT NULL,
  tp_documento           varchar(30) NOT NULL,  -- CONTRATO_ORIGINAL | ADITIVO | TERMO_ENCERRAMENTO | ORDEM_SUSPENSAO
  nm_arquivo             varchar(120) NOT NULL,
  dt_upload              date NOT NULL,
  conteudo_extraido_txt  text NOT NULL          -- no hash, no structured clauses
);
