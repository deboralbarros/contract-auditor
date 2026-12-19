'use client';

/** Last-resort boundary for the authenticated pages: a clear message and a retry, never a blank screen. */
export default function ErrorBoundary({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card state" role="alert">
      <div className="state-icon" aria-hidden="true">!</div>
      <h1>Não foi possível carregar esta tela</h1>
      <p className="muted">O serviço pode estar temporariamente indisponível. Seus dados não foram alterados.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="primary" onClick={reset}>Tentar de novo</button>
      </div>
    </div>
  );
}
