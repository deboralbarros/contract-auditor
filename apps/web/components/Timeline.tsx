import { EVENT_TYPE, dateBR, money } from '@/lib/format';

export type TimelineEvent = { type: string; title: string; description: string; effectiveFrom: string; effectiveTo: string | null; amountCents: number | null; inForce: boolean };
export type TimelineData = {
  at: string;
  stateAt: { status: string; ceilingCents: number; pricesInForce: { itemCode: string; unitCents: number; validFrom: string; addendumNo: number | null }[] };
  events: TimelineEvent[];
};

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

const STATUS_LABEL: Record<string, string> = { IN_FORCE: 'Vigente', SUSPENDED: 'Suspenso', TERMINATED: 'Rescindido', EXPIRED: 'Expirado', NOT_STARTED: 'Ainda não iniciado' };

/** Contract versions on a time axis. The dashed line is the competence date; highlighted bars are in force on it. */
export function Timeline({ data }: { data: TimelineData }) {
  const events = [...data.events].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const points = [ms(data.at), ...events.flatMap((e) => [ms(e.effectiveFrom), ms(e.effectiveTo ?? e.effectiveFrom)])];
  const min = Math.min(...points) - 20 * DAY;
  const max = Math.max(...points) + 20 * DAY;
  const pct = (t: number) => ((t - min) / (max - min)) * 100;

  return (
    <section className="panel" aria-label="Linha do tempo contratual">
      <div className="head" style={{ marginBottom: 10 }}>
        <div>
          <h2 style={{ marginBottom: 2 }}>Linha do tempo contratual</h2>
          <span className="muted">
            Competência <strong>{dateBR(data.at)}</strong> · situação: <strong>{STATUS_LABEL[data.stateAt.status] ?? data.stateAt.status}</strong> · teto vigente{' '}
            <strong>{money(data.stateAt.ceilingCents)}</strong>
          </span>
        </div>
        <span className="muted" style={{ fontSize: 12 }}>
          Azul/vermelho = em vigor na competência · linha tracejada = competência
        </span>
      </div>

      <div className="timeline">
        {events.map((e, i) => {
          const from = ms(e.effectiveFrom);
          const to = e.effectiveTo ? ms(e.effectiveTo) : max - 20 * DAY;
          const left = pct(from);
          const width = Math.max(pct(to) - left, 0.6);
          return (
            <Row key={i} label={`${EVENT_TYPE[e.type] ?? e.type}: ${e.title}`} inForce={e.inForce} title={`${e.description}${e.amountCents != null ? ` · ${money(e.amountCents)}` : ''}`}>
              <div className={`bar ${e.type} ${e.inForce ? 'inforce' : ''}`} style={{ left: `${left}%`, width: `${width}%` }} title={`${dateBR(e.effectiveFrom)} → ${e.effectiveTo ? dateBR(e.effectiveTo) : 'sem fim'}`} />
              <div className="at" style={{ left: `${pct(ms(data.at))}%` }} />
            </Row>
          );
        })}
      </div>

      {data.stateAt.pricesInForce.length > 0 && (
        <div className="chips" aria-label="Preços vigentes na competência">
          <span className="muted">Preços em vigor:</span>
          {data.stateAt.pricesInForce.map((p) => (
            <span className="chip" key={p.itemCode} title={`desde ${dateBR(p.validFrom)}`}>
              {p.itemCode}: {money(p.unitCents)}
              {p.addendumNo ? ` (${p.addendumNo}º aditivo)` : ''}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function Row({ label, inForce, title, children }: { label: string; inForce: boolean; title: string; children: React.ReactNode }) {
  return (
    <>
      <div className={`label ${inForce ? 'inforce' : ''}`} title={title}>{label}</div>
      <div className="track">{children}</div>
    </>
  );
}
