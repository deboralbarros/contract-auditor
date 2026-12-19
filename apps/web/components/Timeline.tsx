import { dateBR, money } from '@/lib/format';

export type TimelineEvent = { type: string; title: string; description: string; effectiveFrom: string; effectiveTo: string | null; amountCents: number | null; inForce: boolean; evidence?: { dateBasis?: string } };
export type TimelineData = {
  at: string;
  stateAt: { status: string; ceilingCents: number; pricesInForce: { itemCode: string; unitCents: number; validFrom: string; addendumNo: number | null }[] };
  events: TimelineEvent[];
};

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const STATUS_LABEL: Record<string, string> = { IN_FORCE: 'Vigente', SUSPENDED: 'Suspenso', TERMINATED: 'Rescindido', EXPIRED: 'Expirado', NOT_STARTED: 'Ainda não iniciado' };

/** Presentation-only wording: the API title for the original term is shown as "Vigência original". */
const displayTitle = (e: TimelineEvent) => (e.type === 'START' ? 'Vigência original' : e.title);

/** Month ticks (first day of the month) with a step that keeps the axis readable whatever the span. */
function monthTicks(min: number, max: number): { t: number; label: string; january: boolean }[] {
  const months = (max - min) / (30.44 * DAY);
  const step = months <= 10 ? 1 : months <= 20 ? 2 : months <= 30 ? 3 : months <= 60 ? 6 : 12;
  const d = new Date(min);
  const y = d.getUTCFullYear();
  let m = d.getUTCMonth() + (d.getUTCDate() > 1 ? 1 : 0);
  m -= m % step; // align to the step so labels land on jan, mar, jul… consistently
  const ticks: { t: number; label: string; january: boolean }[] = [];
  for (let guard = 0; guard < 200; guard++, m += step) {
    const t = Date.UTC(y, m, 1);
    if (t > max) break;
    if (t >= min) {
      const date = new Date(t);
      ticks.push({ t, label: `${MONTHS[date.getUTCMonth()]}/${String(date.getUTCFullYear()).slice(2)}`, january: date.getUTCMonth() === 0 });
    }
  }
  return ticks;
}

const range = (e: TimelineEvent) =>
  e.effectiveTo && e.effectiveTo !== e.effectiveFrom ? `${dateBR(e.effectiveFrom)} → ${dateBR(e.effectiveTo)}` : e.effectiveTo ? dateBR(e.effectiveFrom) : `${dateBR(e.effectiveFrom)} → sem fim`;

/** Contract versions on a time axis. The dashed line is the competence date; blue bars are in force on it. */
export function Timeline({ data }: { data: TimelineData }) {
  const events = [...data.events].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const points = [ms(data.at), ...events.flatMap((e) => [ms(e.effectiveFrom), ms(e.effectiveTo ?? e.effectiveFrom)])];
  const min = Math.min(...points) - 20 * DAY;
  const max = Math.max(...points) + 20 * DAY;
  const pct = (t: number) => ((t - min) / (max - min)) * 100;
  const ticks = monthTicks(min, max);
  const atPct = pct(ms(data.at));

  return (
    <section className="panel timeline-panel" aria-label="Linha do tempo contratual">
      <h2>Linha do tempo contratual</h2>
      <div className="panel-body">
      <div className="tl-head">
        <div>
          <span className="muted">
            Competência <strong>{dateBR(data.at)}</strong> (linha tracejada) · situação: <strong>{STATUS_LABEL[data.stateAt.status] ?? data.stateAt.status}</strong> · teto vigente{' '}
            <strong>{money(data.stateAt.ceilingCents)}</strong>
          </span>
        </div>
        <span className="legend" aria-label="Legenda">
          <i className="sw inforce" /> Azul = em vigor na competência · <i className="sw off" /> Cinza = fora de vigor · <i className="sw susp" /> Vermelho = suspensão
        </span>
      </div>

      <div className="timeline">
        <div />
        <div className="axis" aria-hidden="true">
          <span className={`at-flag ${atPct > 88 ? 'end' : atPct < 12 ? 'start' : ''}`} style={{ left: `${atPct}%` }}>Competência {dateBR(data.at)}</span>
          {ticks.map((k) => (
            <span key={k.t} className={`tick ${k.january ? 'jan' : ''}`} style={{ left: `${pct(k.t)}%` }}>{k.label}</span>
          ))}
        </div>

        {events.map((e, i) => {
          const from = ms(e.effectiveFrom);
          const to = e.effectiveTo ? ms(e.effectiveTo) : max - 20 * DAY;
          const left = pct(from);
          const width = Math.max(pct(to) - left, 0.6);
          const title = displayTitle(e);
          return (
            <Row key={i} title={title} dates={range(e)} review={e.type === 'ADDENDUM_VALUE' && e.evidence?.dateBasis === 'ASSUMED_FROM_START'} inForce={e.inForce} hint={`${e.description}${e.amountCents != null ? ` · ${money(e.amountCents)}` : ''}`}>
              {ticks.map((k) => <span key={k.t} className="grid" style={{ left: `${pct(k.t)}%` }} />)}
              <div className={`bar ${e.type} ${e.inForce ? 'inforce' : ''}`} style={{ left: `${left}%`, width: `${width}%` }} title={`${title}: ${range(e)}${e.inForce ? ' (em vigor na competência)' : ''}`} />
              <div className="at" style={{ left: `${atPct}%` }} />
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
      </div>
    </section>
  );
}

function Row({ title, dates, inForce, hint, review, children }: { title: string; dates: string; inForce: boolean; hint: string; review: boolean; children: React.ReactNode }) {
  return (
    <>
      <div className={`label ${inForce ? 'inforce' : ''}`} title={hint}>
        <div className="t">{title}</div>
        <div className="d">{dates}</div>
        {review && <div className="review" title="O texto do aditivo não traz a data de efeito; ele foi considerado vigente desde o início do contrato.">Data de efeito não informada · revisão humana</div>}
      </div>
      <div className="track">{children}</div>
    </>
  );
}
