'use client';
import { useState } from 'react';

type Source = { documentId: number; fileName: string; ref: string; title: string; text: string };
type Turn = { question: string; answer?: string; sources?: Source[]; mode?: string; disclaimer?: string; error?: string };

/** Q&A over the contract. The answer is AI text grounded on clauses retrieved deterministically; sources are shown verbatim. */
export function AskChat({ code }: { code: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (question.length < 3 || busy) return;
    setQ('');
    setBusy(true);
    const idx = turns.length;
    setTurns((t) => [...t, { question }]);
    const res = await fetch(`/api/bff/contracts/${encodeURIComponent(code)}/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) }).catch(() => null);
    if (res?.status === 401) {
      window.location.assign('/login');
      return;
    }
    let patch: Partial<Turn>;
    if (res?.ok) patch = await res.json();
    else if (res?.status === 503) patch = { error: 'A IA está indisponível no momento. Os dados do contrato continuam disponíveis; tente de novo em instantes.' };
    else if (res?.status === 400 || res?.status === 422) patch = { error: 'Pergunta inválida (mínimo 3 e máximo 500 caracteres).' };
    else patch = { error: 'Não foi possível responder agora.' };
    setTurns((t) => t.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
    setBusy(false);
  }

  return (
    <section className="panel" aria-label="Perguntas sobre o contrato">
      <h2>Pergunte ao contrato</h2>
      <div className="panel-body">
      <p className="muted">Respostas de IA baseadas apenas nas cláusulas recuperadas do GED. Não é parecer jurídico.</p>
      <div className="chat">
        {turns.map((t, i) => (
          <div key={i} className="turn">
            <p className="q">{t.question}</p>
            {!t.answer && !t.error && <div className="skeleton" style={{ width: '60%' }} aria-busy="true" />}
            {t.error && <p role="alert" className="notice">{t.error}</p>}
            {t.answer && (
              <>
                <p className="a"><span className="badge ai">IA</span> {t.answer}</p>
                {t.sources && t.sources.length > 0 ? (
                  <details>
                    <summary>{t.sources.length} cláusula(s) consultada(s)</summary>
                    {t.sources.map((s, k) => (
                      <blockquote key={k} className="clause"><strong>{s.ref}{s.title ? ` — ${s.title}` : ''}</strong> · {s.fileName}{'\n'}{s.text}</blockquote>
                    ))}
                  </details>
                ) : (
                  <p className="muted">Nenhuma cláusula relevante encontrada.</p>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="row ask-form">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: Houve suspensão da execução em 2025?" maxLength={500} aria-label="Pergunta" style={{ flex: 1 }} />
        <button className="primary" disabled={busy || q.trim().length < 3}>{busy ? 'Consultando…' : 'Perguntar'}</button>
      </form>
      </div>
    </section>
  );
}
