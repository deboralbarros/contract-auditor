import { PrismaClient } from '../generated/source/client';
import { Movement } from '../core/balance/balance';
import { Measurement } from '../core/balance/reconciliation';
import { findAddendumEffect } from '../core/parsing/addendum-dates';
import { dbDateToIso } from '../core/parsing/dates';
import { formatBrl } from '../core/format/labels';
import { toCents } from '../core/parsing/money';
import { AuditInput } from '../core/rules/context';
import { IsoDate } from '../core/types';

export interface SourceDocument {
  id: number;
  type: string;
  fileName: string;
  uploadedAt: IsoDate;
  content: string;
}

/** Reads the source systems with the typed, read-only client and normalises them for the core. */
export class SourceReader {
  constructor(private readonly prisma: PrismaClient) {}

  async listContractCodes(): Promise<string[]> {
    const rows = await this.prisma.tb_contratos_mestre.findMany({ select: { cd_contrato: true }, orderBy: { cd_contrato: 'asc' } });
    return rows.map((r) => r.cd_contrato);
  }

  async loadDocuments(code: string): Promise<SourceDocument[]> {
    const rows = await this.prisma.tb_anexos_ged.findMany({ where: { cd_contrato: code }, orderBy: { id_anexo: 'asc' } });
    return rows.map((d) => ({ id: d.id_anexo, type: d.tp_documento, fileName: d.nm_arquivo, uploadedAt: dbDateToIso(d.dt_upload), content: d.conteudo_extraido_txt }));
  }

  async loadAuditInput(code: string, today: IsoDate): Promise<AuditInput> {
    const [c, prices, bulletins, invoices, docs] = await Promise.all([
      this.prisma.tb_contratos_mestre.findUniqueOrThrow({ where: { cd_contrato: code } }),
      this.prisma.tb_itens_lpu_origem.findMany({ where: { cd_contrato: code } }),
      this.prisma.tb_medicoes_campo.findMany({ where: { cd_contrato: code } }),
      this.prisma.tb_faturas_sap.findMany({ where: { cd_contrato: code } }),
      this.loadDocuments(code),
    ]);
    const effectOf = (cents: number | null) => (cents ? findAddendumEffect(docs, formatBrl(cents)) : undefined);
    const a1 = c.vl_aditivo_1 == null ? null : toCents(c.vl_aditivo_1);
    const a2 = c.vl_aditivo_2 == null ? null : toCents(c.vl_aditivo_2);
    return {
      today,
      contract: {
        code: c.cd_contrato,
        category: c.cd_categoria,
        regional: c.cd_regional,
        startText: c.dt_inicio_orig,
        endText: c.dt_fim_orig,
        extensionEndText: c.dt_prorrogacao_fim,
        ceilingInitialCents: toCents(c.vl_teto_inicial),
        addendum1Cents: a1,
        addendum2Cents: a2,
        addendum1Effect: effectOf(a1),
        addendum2Effect: effectOf(a2),
        legalNotes: c.ds_obs_juridica,
      },
      priceRows: prices.map((p) => ({
        itemCode: p.cd_item_servico,
        unitCents: toCents(p.vl_unitario),
        startDate: dbDateToIso(p.dt_inicio_vigencia),
        endDate: p.dt_fim_vigencia ? dbDateToIso(p.dt_fim_vigencia) : null,
        addendumNo: p.nr_aditivo_origem,
      })),
      measurements: bulletins.map(
        (b): Measurement => ({
          boletimId: b.id_boletim,
          contractCode: b.cd_contrato,
          itemCode: b.cd_item_servico,
          executionDate: dbDateToIso(b.dt_execucao_servico),
          approvalDate: dbDateToIso(b.dt_aprovacao_campo),
          qty: Number(b.qtd_medida.toFixed(2)),
          slaPct: Number(b.pct_sla_atingido.toFixed(2)),
        }),
      ),
      movements: invoices.map(
        (i): Movement => ({
          lineId: i.id_linha,
          docNo: i.nr_doc_miro,
          contractCode: i.cd_contrato,
          boletimId: i.id_boletim_ref,
          type: i.tp_movimento as 'FATURA' | 'ESTORNO',
          issueDate: dbDateToIso(i.dt_emissao_nf),
          qty: Number(i.qtd_faturada.toFixed(2)),
          unitCents: toCents(i.vl_unitario_cobrado),
          totalCents: toCents(i.vl_total_movimento),
        }),
      ),
    };
  }
}
