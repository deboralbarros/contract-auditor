'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

type Phase = 'connecting' | 'streaming' | 'ready' | 'failed';

/**
 * AI draft column. It streams over SSE (through the Next proxy) and is fully independent from the financial
 * columns: those are rendered by the server before this component mounts, so a slow or failed AI call can only
 * ever affect this box. The server ends every stream with `done`; if the AI failed, it is the deterministic
 * template and carries the "Gerado sem IA" label.
 */
export function DraftPanel({ exceptionId, canApprove }: { exceptionId: string; canApprove: boolean }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('connecting');
  const [text, setText] = useState('');
  const [original, setOriginal] = useState('');
  const [noAi, setNoAi] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [approved, setApproved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    setPhase('connecting');
    setText('');
    setNoAi(false);
    setMsg(null);
    const es = new EventSource(`/api/bff/exceptions/${exceptionId}/draft/stream`);
    const data = (e: Event) => JSON.parse((e as MessageEvent).data);
    es.addEventListener('status', () => setPhase('streaming'));
    es.addEventListener('chunk', (e) => {
      setPhase('streaming');
      setText((t) => t + data(e).text);
    });
    es.addEventListener('reset', () => setText('')); // a retry after partial output: drop the partial text
    es.addEventListener('fallback', () => setNoAi(true));
    es.addEventListener('done', (e) => {
      const d = data(e);
      closed.current = true;
      es.close();
      setText(d.content);
      setOriginal(d.content);
      setNoAi(!d.generatedByAi);
      setDraftId(d.draftId);
      setApproved(d.status === 'APPROVED');
      setPhase('ready');
    });
    es.onerror = () => {
      if (closed.current) return;
      closed.current = true;
      es.close(); // EventSource would otherwise reconnect on its own and restart the generation
      setPhase('failed');
    };
    return () => {
      closed.current = true;
      es.close();
    };
  }, [exceptionId, attempt]);

  const approve = useCallback(async () => {
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/bff/exceptions/${exceptionId}/draft/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ draftId, ...(text !== original ? { content: text } : {}) }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setApproved(true);
      router.refresh();
    } else if (res?.status === 401) window.location.assign('/login');
    else if (res?.status === 409) setMsg('Esta minuta já foi aprovada ou mudou. Recarregue a página.');
    else if (res?.status === 403) setMsg('Seu papel não permite aprovar minutas.');
    else setMsg('Não foi possível aprovar agora. Tente novamente.');
  }, [exceptionId, draftId, text, original, router]);

  const live = phase === 'connecting' || phase === 'streaming';
  return (
    <section className="panel" aria-label="Minuta de notificação">
      <div className="head" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>Minuta de notificação</h2>
        {noAi && phase === 'ready' && <span className="badge noai">Gerado sem IA</span>}
        {approved && <span className="badge APPROVED">Aprovada</span>}
      </div>

      {phase === 'connecting' && (
        <div aria-busy="true">
          <div className="skeleton" style={{ width: '90%' }} />
          <div className="skeleton" style={{ width: '70%' }} />
          <div className="skeleton" style={{ width: '80%' }} />
          <p className="muted">Gerando a minuta…</p>
        </div>
      )}

      {phase === 'failed' && (
        <div className="notice" role="alert">
          Não foi possível carregar a minuta agora. Os dados financeiros ao lado não foram afetados.
          <div className="row"><button className="secondary" onClick={() => setAttempt((a) => a + 1)}>Tentar de novo</button></div>
        </div>
      )}

      {phase === 'streaming' && <div className={`draft-text live`} aria-live="polite">{text}</div>}
      {noAi && live && <p className="muted">A IA não respondeu; usando o modelo padrão…</p>}

      {phase === 'ready' &&
        (canApprove && !approved ? (
          <textarea className="draft-edit" value={text} onChange={(e) => setText(e.target.value)} aria-label="Texto da minuta (editável)" />
        ) : (
          <div className="draft-text">{text}</div>
        ))}

      {phase === 'ready' && (
        <>
          <p className="muted" style={{ fontSize: 12 }}>
            {noAi ? 'Modelo determinístico: a IA estava indisponível. ' : 'Rascunho gerado por IA. '}
            Aprovar apenas registra o texto final; nada é enviado.
          </p>
          {canApprove && !approved && (
            <div className="row">
              <button className="primary" onClick={approve} disabled={busy || !text.trim()}>{busy ? 'Aprovando…' : text !== original ? 'Aprovar com edições' : 'Aprovar minuta'}</button>
              <button className="secondary" onClick={() => setAttempt((a) => a + 1)} disabled={busy}>Gerar de novo</button>
            </div>
          )}
          {!canApprove && !approved && <p className="muted">Somente gestores regionais aprovam minutas.</p>}
          {msg && <p role="alert" className="error">{msg}</p>}
        </>
      )}
    </section>
  );
}
