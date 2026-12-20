import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DecisionBar } from '@/components/DecisionBar';
import { DraftPanel } from '@/components/DraftPanel';
import { Timeline, type TimelineData } from '@/components/Timeline';
import { ApiError, api, getMe } from '@/lib/api';
import { REASONS, SEVERITY, STATUS, categoryLabel, dateBR, documentTypeLabel, money, ruleLabel } from '@/lib/format';

type Detail = {
  id: string; contractCode: string; regional: string; category: string; ruleCode: string; severity: string; status: string; title: string; summary: string; impactCents: number; version: number;
  calcMemory: { label: string; value: string }[];
  clause: { documentType: string; fileName: string; ref: string; title: string; text: string } | null;
  financials: {
    ceilingCents: number; consumedCents: number; balanceCents: number;
    lines: { lineId: number; docNo: string; type: string; issueDate: string; qty: number; unitCents: number; signedCents: number }[];
    measurement: { boletimId: number; itemCode: string; executionDate: string } | null;
  };
  decision: { outcome: string; reasonCode: string | null; comment: string | null; contestedRule: string | null; decidedBy: string; decidedAt: string } | null;
};

export default async function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  const ex = await api<Detail>(`/exceptions/${id}`).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });

  // Competence date = execution date of the audited measurement. The timeline can fail without taking the page down.
  const at = ex.financials.measurement?.executionDate;
  const timeline = await api<TimelineData>(`/contracts/${ex.contractCode}/timeline${at ? `?at=${at}` : ''}`).catch(() => null);

  const open = ex.status === 'OPEN';
  const isManager = me.role === 'REGIONAL_MANAGER';
  const canReject = open && (isManager || me.role === 'REGIONAL_AUDITOR');

  return (
    <>
      <div className="crumbs"><Link href="/exceptions">← Fila de exceções</Link></div>

      <header className="ws-head card">
        <div className="ws-main">
          <h1>{ex.title}</h1>
          <p className="muted">{ex.summary}</p>
          <div className="meta">
            <span className={`badge ${ex.severity}`} title="Severidade da exceção">Severidade {SEVERITY[ex.severity].toLowerCase()}</span>
            <span className={`badge ${ex.status}`} title="Situação da exceção">{STATUS[ex.status]}</span>
            <Link className="kv" href={`/contracts/${ex.contractCode}`} title="Abrir o contrato"><span>Contrato</span><b>{ex.contractCode} ↗</b></Link>
            <span className="kv"><span>Categoria</span><b>{categoryLabel(ex.category)}</b></span>
            <span className="kv"><span>Regional</span><b>{ex.regional}</b></span>
            <span className="kv" title={ex.ruleCode}><span>Regra</span><b>{ruleLabel(ex.ruleCode)}</b></span>
          </div>
        </div>
        <aside className="ws-side" aria-label="Impacto e decisão">
          <div className="impact"><span>Impacto financeiro</span><strong>{money(ex.impactCents)}</strong></div>
          {open && (canReject || isManager) && (
            <div className="decision">
              <span className="decision-label">Decisão</span>
              <DecisionBar exceptionId={ex.id} version={ex.version} ruleCode={ex.ruleCode} canApprove={isManager} canReject={canReject} />
            </div>
          )}
          {open && !canReject && !isManager && <p className="perm-note">Seu perfil tem acesso somente de leitura nesta exceção.</p>}
        </aside>
      </header>

      {ex.decision && (
        <div className="card decided">
          <strong>{ex.decision.outcome === 'APPROVED' ? 'Aprovada' : 'Rejeitada'}</strong> por {ex.decision.decidedBy} em {dateBR(ex.decision.decidedAt)}
          {ex.decision.reasonCode && <> · motivo: {REASONS[ex.decision.reasonCode]}</>}
          {ex.decision.contestedRule && <> · regra contestada: {ruleLabel(ex.decision.contestedRule)}</>}
          {ex.decision.comment && <div className="muted">“{ex.decision.comment}”</div>}
        </div>
      )}

      {timeline ? <Timeline data={timeline} /> : <div className="notice">Não foi possível carregar a linha do tempo deste contrato agora.</div>}

      <div className="cols">
        <section className="panel" aria-label="Memória de cálculo">
          <h2>Memória de cálculo</h2>
          <div className="panel-body">
            <dl className="memory">
              {ex.calcMemory.map((s, i) => (
                <div key={i} style={{ display: 'contents' }}><dt>{s.label}</dt><dd>{s.value}</dd></div>
              ))}
            </dl>
            <h3 className="sub">Saldo do contrato</h3>
            <dl className="memory">
              <dt>Teto</dt><dd>{money(ex.financials.ceilingCents)}</dd>
              <dt>Consumido</dt><dd>{money(ex.financials.consumedCents)}</dd>
              <dt>Saldo</dt><dd className={ex.financials.balanceCents < 0 ? 'neg' : undefined}>{money(ex.financials.balanceCents)}</dd>
            </dl>
            {ex.financials.lines.length > 0 && (
              <table className="lines">
                <thead><tr><th>Doc.</th><th>Tipo</th><th>Emissão</th><th className="num">Valor</th></tr></thead>
                <tbody>
                  {ex.financials.lines.map((l) => (
                    <tr key={l.lineId}><td>{l.docNo}</td><td>{l.type}</td><td>{dateBR(l.issueDate)}</td><td className="num">{money(l.signedCents)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section className="panel" aria-label="Cláusula contratual literal">
          <h2>Cláusula literal</h2>
          <div className="panel-body">
            {ex.clause ? (
              <>
                <p className="clause-src"><strong>{ex.clause.ref}{ex.clause.title ? ` — ${ex.clause.title}` : ''}</strong><br />{documentTypeLabel(ex.clause.documentType)} · {ex.clause.fileName}</p>
                <blockquote className="clause">{ex.clause.text}</blockquote>
              </>
            ) : (
              <p className="muted">Nenhuma cláusula localizada para esta regra.</p>
            )}
          </div>
        </section>

        <DraftPanel exceptionId={ex.id} canApprove={isManager && open} />
      </div>
    </>
  );
}
