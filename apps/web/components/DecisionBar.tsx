'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { REASONS, RULE } from '@/lib/format';
import { Select } from './Select';

type Props = { exceptionId: string; version: number; ruleCode: string; canApprove: boolean; canReject: boolean };

/** Approve (managers) or reject with a structured reason (auditors and managers). Sends the version it saw. */
export function DecisionBar({ exceptionId, version, ruleCode, canApprove, canReject }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('FALSE_POSITIVE');
  const [comment, setComment] = useState('');
  const [contested, setContested] = useState(ruleCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsComment = reason === 'OTHER';
  const valid = !needsComment || comment.trim().length >= 10;

  async function send(body: object) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/bff/exceptions/${exceptionId}/decision`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, expectedVersion: version }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setOpen(false);
      router.refresh();
      return;
    }
    const msg = res ? ((await res.json().catch(() => ({}))) as { message?: string }).message : undefined;
    if (res?.status === 401) {
      window.location.assign('/login'); // session no longer valid (expired, or the user no longer exists)
      return;
    }
    if (res?.status === 409) setError('Esta exceção já foi decidida ou mudou enquanto você a analisava. Atualize a página.');
    else if (res?.status === 403) setError('Seu papel não permite esta decisão.');
    // server messages are shown only for client errors the API words itself; 400 (validation) and 5xx stay generic
    else setError(res && res.status >= 401 && res.status < 500 && res.status !== 400 && msg ? msg : 'Não foi possível registrar a decisão. Tente novamente.');
  }

  return (
    <div>
      <div className="row" style={{ marginTop: 0 }}>
        {canApprove && <button className="primary" disabled={busy} onClick={() => send({ outcome: 'APPROVED' })}>Aprovar exceção</button>}
        {canReject && <button className="secondary" disabled={busy} onClick={() => setOpen(true)}>Rejeitar…</button>}
      </div>
      {!open && error && <p role="alert" className="error">{error}</p>}

      {open && (
        <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Rejeitar exceção">
          <form
            className="card modal"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) void send({ outcome: 'REJECTED', reasonCode: reason, comment: comment.trim() || undefined, contestedRule: contested.trim() || undefined });
            }}
          >
            <h1>Rejeitar exceção</h1>
            <p className="muted">O motivo estruturado alimenta o ajuste das regras.</p>
            <Select label="Motivo" value={reason} onChange={setReason} options={Object.entries(REASONS).map(([value, label]) => ({ value, label }))} />
            <Select
              label="Regra contestada"
              value={contested}
              onChange={setContested}
              options={(RULE[ruleCode] ? Object.keys(RULE) : [ruleCode, ...Object.keys(RULE)]).map((c) => ({ value: c, label: RULE[c] ?? c }))}
            />
            <label>Comentário {needsComment ? '(obrigatório, mín. 10 caracteres)' : '(opcional)'}
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={2000} required={needsComment} />
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
              <button className="danger" disabled={busy || !valid}>{busy ? 'Registrando…' : 'Confirmar rejeição'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
