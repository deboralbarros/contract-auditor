import Link from 'next/link';
import { api } from '@/lib/api';
import { CATEGORY, RULE, SEVERITY, STATUS, categoryLabel, dateBR, money } from '@/lib/format';

type Item = { id: string; contractCode: string; regional: string; category: string; ruleCode: string; severity: string; status: string; title: string; summary: string; impactCents: number; detectedAt: string };
type Paged = { items: Item[]; total: number; page: number; pageSize: number };
type SP = Record<string, string | undefined>;

const FILTERS = ['status', 'severity', 'category', 'ruleCode', 'contractCode'] as const;

export default async function ExceptionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = new URLSearchParams({ pageSize: '15', page: sp.page ?? '1' });
  for (const k of FILTERS) if (sp[k]) q.set(k, sp[k]!);
  const data = await api<Paged>(`/exceptions?${q}`);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const link = (page: number) => {
    const p = new URLSearchParams(q);
    p.set('page', String(page));
    p.delete('pageSize');
    return `/exceptions?${p}`;
  };

  return (
    <>
      <div className="page-head">
        <h1>Fila de exceções</h1>
        <p className="muted">{data.total} exceções encontradas. Os valores abaixo vêm do motor determinístico; a IA só aparece na minuta.</p>
      </div>

      <form className="filters card" method="get" aria-label="Filtros da fila">
        <label>Status
          <select name="status" defaultValue={sp.status ?? ''}>
            <option value="">Todos</option>
            {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Severidade
          <select name="severity" defaultValue={sp.severity ?? ''}>
            <option value="">Todas</option>
            {Object.entries(SEVERITY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Categoria
          <select name="category" defaultValue={sp.category ?? ''}>
            <option value="">Todas</option>
            {Object.entries(CATEGORY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Regra
          <select name="ruleCode" defaultValue={sp.ruleCode ?? ''}>
            <option value="">Todas</option>
            {Object.entries(RULE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Contrato
          <input name="contractCode" defaultValue={sp.contractCode ?? ''} placeholder="CT-2024-0101" />
        </label>
        <button className="primary">Filtrar</button>
      </form>

      {data.items.length === 0 ? (
        <div className="card state">
          <div className="state-icon" aria-hidden="true">∅</div>
          <p className="muted">Nenhuma exceção com esses filtros.</p>
        </div>
      ) : (
        <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Severidade</th><th>Exceção</th><th>Contrato</th><th>Regional</th><th className="num">Impacto</th><th>Status</th><th>Detectada</th></tr>
          </thead>
          <tbody>
            {data.items.map((e) => (
              <tr key={e.id}>
                <td><span className={`badge ${e.severity}`}>{SEVERITY[e.severity]}</span></td>
                <td>
                  <Link href={`/exceptions/${e.id}`}><strong>{e.title}</strong></Link>
                  <div className="muted">{e.summary}</div>
                </td>
                <td>{e.contractCode}<div className="muted">{categoryLabel(e.category)}</div></td>
                <td>{e.regional}</td>
                <td className="num money">{money(e.impactCents)}</td>
                <td><span className={`badge ${e.status}`}>{STATUS[e.status]}</span></td>
                <td>{dateBR(e.detectedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      <div className="pager">
        <span className="muted">Página {data.page} de {pages}</span>
        {data.page > 1 && <Link href={link(data.page - 1)}>← Anterior</Link>}
        {data.page < pages && <Link href={link(data.page + 1)}>Próxima →</Link>}
      </div>
    </>
  );
}
