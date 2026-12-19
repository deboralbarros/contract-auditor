-- Deterministic seed for the source systems. Each contract exists to exercise specific edge cases.
-- Reference "today" for the audit is fixed at 2026-12-19 (injected as a clock, never read from the system).

-- ───────────── tb_contratos_mestre ─────────────
INSERT INTO src.tb_contratos_mestre
(cd_contrato, cd_categoria, cd_regional, dt_inicio_orig, dt_fim_orig, dt_prorrogacao_fim, vl_teto_inicial, vl_aditivo_1, vl_aditivo_2, vl_saldo_calculado, ds_obs_juridica) VALUES
-- 0101: retroactive price adjustment (new LPU price effective 01/09/2025, registered later, dt_fim_vigencia left NULL)
('CT-2024-0101','LIMPEZA','SUL','01/03/2024','28/02/2026','28/02/2027',1200000.00,NULL,NULL,1200000.00,
 $$1º Termo Aditivo: prorrogação por 12 meses e reajuste anual de 12% sobre os preços unitários da LPU, com efeitos retroativos a 01/09/2025.$$),
-- 0102: suspension written in free text
('CT-2024-0102','LIMPEZA','SUL','01/06/2024','31/05/2026',NULL,800000.00,NULL,NULL,800000.00,
 $$SUSPENSÃO TEMPORÁRIA: execução suspensa de 15/05/2025 a 14/07/2025 por ordem da Diretoria Regional (OS 012/2025). Retomada em 15/07/2025.$$),
-- 0103: early termination with residual billing (cut-off 31/03/2026)
('CT-2023-0103','ENGENHARIA','SUDESTE','01/10/2023','30/09/2026',NULL,2000000.00,NULL,NULL,2000000.00,
 $$ENCERRAMENTO ANTECIPADO por mútuo acordo (Termo de Encerramento nº 03/2026). Data de corte: 31/03/2026. Serviços executados até a data de corte poderão ser faturados após essa data.$$),
-- 0104: extension without budget
('CT-2024-0104','ENGENHARIA','SUDESTE','01/01/2024','31/12/2025','30/06/2026',1500000.00,NULL,NULL,1500000.00,
 $$2º Termo Aditivo: prorrogação do prazo por 6 meses, sem acréscimo de valor.$$),
-- 0105: reversal (ESTORNO) stored as positive value, one of them larger than the original invoice
('CT-2024-0105','LIMPEZA','NORDESTE','01/02/2024','31/01/2027',NULL,600000.00,NULL,NULL,600000.00,NULL),
-- 0106: balance exhausted after additive; multi-line MIRO; invoice before bulletin; orphan invoice
('CT-2024-0106','TI_SERVICOS','NORDESTE','01/04/2024','31/03/2027',NULL,300000.00,50000.00,NULL,300000.00,
 $$1º Termo Aditivo: acréscimo de R$ 50.000,00 ao valor global do contrato.$$),
-- 0107: additives above the category limit (engineering pack)
('CT-2024-0107','ENGENHARIA','SUL','01/05/2024','30/04/2027',NULL,1000000.00,150000.00,140000.00,1000000.00,
 $$1º e 2º Termos Aditivos: acréscimo quantitativo de serviços de R$ 150.000,00 e R$ 140.000,00, respectivamente.$$),
-- 0108: SLA below target without deflator applied (cleaning pack)
('CT-2025-0108','LIMPEZA','SUL','01/01/2025','31/12/2026',NULL,900000.00,NULL,NULL,900000.00,NULL),
-- 0109: clean contract (control: must yield no exceptions)
('CT-2025-0109','TI_SERVICOS','SUDESTE','01/02/2025','31/01/2027',NULL,400000.00,NULL,NULL,400000.00,NULL),
-- 0110: ambiguous suspension text, no dates -> parser must NOT guess, manual review required
('CT-2024-0110','LIMPEZA','NORDESTE','01/07/2024','30/06/2026',NULL,500000.00,NULL,NULL,500000.00,
 $$Contrato com execução parcialmente suspensa conforme alinhamento verbal com a fiscalização; aguardando parecer jurídico.$$),
-- 0111: invalid calendar date in the master table
('CT-2025-0111','LIMPEZA','SUDESTE','01/03/2025','31/02/2027',NULL,250000.00,NULL,NULL,250000.00,NULL),
-- 0112: price above LPU + billed quantity above measured (used for concurrency tests)
('CT-2025-0112','TI_SERVICOS','SUL','01/03/2025','28/02/2027',NULL,200000.00,NULL,NULL,200000.00,NULL);

-- ───────────── tb_itens_lpu_origem ─────────────
INSERT INTO src.tb_itens_lpu_origem (cd_contrato, cd_item_servico, vl_unitario, dt_inicio_vigencia, dt_fim_vigencia, nr_aditivo_origem) VALUES
-- 0101: NULL end dates even though a newer price exists (must be resolved by competence date)
('CT-2024-0101','LMP-001',5.00,'2024-03-01',NULL,0),
('CT-2024-0101','LMP-001',5.60,'2025-09-01',NULL,1),
('CT-2024-0101','LMP-002',3.20,'2024-03-01',NULL,0),
('CT-2024-0101','LMP-002',3.58,'2025-09-01',NULL,1),
('CT-2024-0102','LMP-001',5.20,'2024-06-01',NULL,0),
('CT-2023-0103','ENG-001',180.00,'2023-10-01',NULL,0),
('CT-2024-0104','ENG-002',95.00,'2024-01-01',NULL,0),
('CT-2024-0105','LMP-001',4.80,'2024-02-01',NULL,0),
('CT-2024-0106','TI-001',25.00,'2024-04-01',NULL,0),
('CT-2024-0106','TI-002',150.00,'2024-04-01',NULL,0),
('CT-2024-0107','ENG-001',170.00,'2024-05-01',NULL,0),
('CT-2025-0108','LMP-001',5.10,'2025-01-01',NULL,0),
('CT-2025-0109','TI-001',22.00,'2025-02-01',NULL,0),
('CT-2024-0110','LMP-002',3.30,'2024-07-01',NULL,0),
('CT-2025-0111','LMP-001',5.00,'2025-03-01',NULL,0),
('CT-2025-0112','TI-002',140.00,'2025-03-01',NULL,0);

-- ───────────── tb_medicoes_campo ─────────────
-- (id_boletim, contrato, item, dt_execucao_servico, dt_aprovacao_campo, qtd_medida, pct_sla)
INSERT INTO src.tb_medicoes_campo VALUES
(1001,'CT-2024-0101','LMP-001','2025-07-15','2025-07-20',10000,98.50),
(1002,'CT-2024-0101','LMP-001','2025-10-10','2025-10-15',10000,99.00),  -- billed with the OLD price
(1003,'CT-2024-0101','LMP-002','2025-11-05','2025-11-10', 4000,98.20),
(1004,'CT-2024-0101','LMP-001','2025-09-01','2025-09-05', 6000,98.00),  -- exactly on the adjustment date
(2001,'CT-2024-0102','LMP-001','2025-04-20','2025-04-25', 8000,98.40),
(2002,'CT-2024-0102','LMP-001','2025-06-10','2025-06-15', 8000,98.00),  -- executed during suspension
(2003,'CT-2024-0102','LMP-001','2025-07-20','2025-07-25', 8000,98.60),
(3003,'CT-2023-0103','ENG-001','2026-02-15','2026-02-20',  200,98.30),
(3001,'CT-2023-0103','ENG-001','2026-03-20','2026-03-28',  200,98.00),  -- before cut-off, billed after: valid residual
(3002,'CT-2023-0103','ENG-001','2026-04-10','2026-04-15',  100,98.00),  -- after cut-off: invalid
(4001,'CT-2024-0104','ENG-002','2025-11-12','2025-11-18',  400,98.50),
(4002,'CT-2024-0104','ENG-002','2026-03-12','2026-03-18',  500,98.20),  -- valid only thanks to the extension
(4003,'CT-2024-0104','ENG-002','2026-07-08','2026-07-14',  300,98.00),  -- after extended end: invalid
(5001,'CT-2024-0105','LMP-001','2025-09-10','2025-09-15',20000,98.20),
(5002,'CT-2024-0105','LMP-001','2025-10-12','2025-10-17',10000,98.00),
(6001,'CT-2024-0106','TI-002','2026-01-20','2026-01-25',  800,98.60),
(6002,'CT-2024-0106','TI-002','2026-01-27','2026-01-30',  700,98.40),
(6003,'CT-2024-0106','TI-002','2026-03-10','2026-03-15',  600,98.30),
(6004,'CT-2024-0106','TI-002','2026-04-20','2026-05-10',  300,98.10),  -- approved AFTER the invoice
(7001,'CT-2024-0107','ENG-001','2025-06-10','2025-06-15',  100,98.50),
(8001,'CT-2025-0108','LMP-001','2025-11-10','2025-11-14',12000,94.50),  -- SLA below target
(8002,'CT-2025-0108','LMP-001','2025-11-20','2025-11-24', 5000,98.20),
(8003,'CT-2025-0108','LMP-001','2025-12-05','2025-12-09', 8000,97.00),
(9001,'CT-2025-0109','TI-001','2025-09-08','2025-09-12', 1000,98.90),
(9002,'CT-2025-0109','TI-001','2025-10-08','2025-10-13',  800,99.10),
(10001,'CT-2024-0110','LMP-002','2025-12-05','2025-12-09',6000,98.10),
(11001,'CT-2025-0111','LMP-001','2025-08-12','2025-08-15',3000,98.30),
(12001,'CT-2025-0112','TI-002','2026-01-15','2026-01-20',  100,98.40),
(12002,'CT-2025-0112','TI-002','2026-02-10','2026-02-14',   80,98.60);

-- ───────────── tb_faturas_sap ─────────────
-- (nr_doc_miro, contrato, id_boletim_ref, tp_movimento, dt_emissao_nf, qtd, vl_unit, vl_total). id_linha is serial.
INSERT INTO src.tb_faturas_sap (nr_doc_miro, cd_contrato, id_boletim_ref, tp_movimento, dt_emissao_nf, qtd_faturada, vl_unitario_cobrado, vl_total_movimento) VALUES
('5100001','CT-2024-0101',1001,'FATURA','2025-08-02',10000,5.00,50000.00),
('5100002','CT-2024-0101',1002,'FATURA','2025-11-03',10000,5.00,50000.00),
('5100003','CT-2024-0101',1003,'FATURA','2025-12-02', 4000,3.58,14320.00),
('5100004','CT-2024-0101',1004,'FATURA','2025-10-02', 6000,5.60,33600.00),
('5200001','CT-2024-0102',2001,'FATURA','2025-05-05', 8000,5.20,41600.00),
('5200002','CT-2024-0102',2002,'FATURA','2025-07-03', 8000,5.20,41600.00),
('5200003','CT-2024-0102',2003,'FATURA','2025-08-04', 8000,5.20,41600.00),
('5300001','CT-2023-0103',3003,'FATURA','2026-03-05',  200,180.00,36000.00),
('5300002','CT-2023-0103',3001,'FATURA','2026-05-10',  200,180.00,36000.00),  -- same MIRO, two lines
('5300002','CT-2023-0103',3002,'FATURA','2026-05-10',  100,180.00,18000.00),
('5400001','CT-2024-0104',4001,'FATURA','2025-12-05',  400,95.00,38000.00),
('5400002','CT-2024-0104',4002,'FATURA','2026-04-06',  500,95.00,47500.00),
('5400003','CT-2024-0104',4003,'FATURA','2026-08-04',  300,95.00,28500.00),
('5500001','CT-2024-0105',5001,'FATURA','2025-10-02',20000,4.80,96000.00),
('5500002','CT-2024-0105',5001,'ESTORNO','2025-10-20', 5000,4.80,24000.00),   -- valid partial reversal (positive!)
('5500003','CT-2024-0105',5002,'FATURA','2025-11-04',10000,4.80,48000.00),
('5500004','CT-2024-0105',5002,'ESTORNO','2025-11-20',12500,4.80,60000.00),   -- larger than the invoice
('5600001','CT-2024-0106',6001,'FATURA','2026-02-03',  800,150.00,120000.00), -- same MIRO, two lines
('5600001','CT-2024-0106',6002,'FATURA','2026-02-03',  700,150.00,105000.00),
('5600002','CT-2024-0106',6003,'FATURA','2026-04-02',  600,150.00,90000.00),
('5600003','CT-2024-0106',NULL,'FATURA','2026-05-02',  300,150.00,45000.00),  -- precedes bulletin 6004; crosses the ceiling
('5600004','CT-2024-0106',NULL,'FATURA','2026-06-01',  100,25.00,2500.00),    -- orphan: no bulletin ever arrives
('5700001','CT-2024-0107',7001,'FATURA','2025-07-02',  100,170.00,17000.00),
('5800001','CT-2025-0108',8001,'FATURA','2025-12-03',12000,5.10,61200.00),
('5800002','CT-2025-0108',8002,'FATURA','2025-12-03', 5000,5.10,25500.00),
('5800003','CT-2025-0108',8003,'FATURA','2026-01-06', 8000,5.10,40800.00),
('5900001','CT-2025-0109',9001,'FATURA','2025-10-02', 1000,22.00,22000.00),
('5900002','CT-2025-0109',9002,'FATURA','2025-11-04',  800,22.00,17600.00),
('6010001','CT-2024-0110',10001,'FATURA','2026-01-07',6000,3.30,19800.00),
('6110001','CT-2025-0111',11001,'FATURA','2025-09-03',3000,5.00,15000.00),
('6120001','CT-2025-0112',12001,'FATURA','2026-02-04', 100,155.00,15500.00),  -- above LPU price (140)
('6120002','CT-2025-0112',12002,'FATURA','2026-03-03', 120,140.00,16800.00);  -- billed 120, measured 80
