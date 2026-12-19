import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AskChat } from '@/components/AskChat';
import { Timeline, type TimelineData } from '@/components/Timeline';
import { ApiError, api } from '@/lib/api';
import { categoryLabel, dateBR, money } from '@/lib/format';
import { Shell } from '@/components/Shell';

type ContractTimeline = TimelineData & { contract: { code: string; category: string; regional: string; startDate: string; effectiveEnd: string; ceilingCents: number; addendaCents: number } };

export default async function ContractPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ at?: string }> }) {
  const { code } = await params;
  const { at } = await searchParams;
  const valid = at && /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : undefined;
  const data = await api<ContractTimeline>(`/contracts/${encodeURIComponent(code)}/timeline${valid ? `?at=${valid}` : ''}`).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const c = data.contract;
  return (
    <Shell>
      <div className="crumbs"><Link href="/exceptions">← Fila de exceções</Link> · <Link href={`/exceptions?contractCode=${c.code}`}>Exceções deste contrato</Link></div>
      <header className="card contract-head">
        <h1>{c.code}</h1>
        <p className="muted">{categoryLabel(c.category)} · {c.regional} · vigência {dateBR(c.startDate)} a {dateBR(c.effectiveEnd)} · teto inicial {money(c.ceilingCents)} · aditivos {money(c.addendaCents)}</p>
        <form method="get" className="contract-at">
          <label htmlFor="at">Competência</label>
          <input id="at" type="date" name="at" defaultValue={data.at} />
          <button className="secondary">Ver estado nesta data</button>
        </form>
      </header>
      <Timeline data={data} />
      <div className="contract-ask"><AskChat code={c.code} /></div>
    </Shell>
  );
}
