'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { login } from './actions';

/** Abstract contract-timeline motif: horizontal bars and a dashed "competence" line. Decorative, carries no data. */
function TimelineArt() {
  return (
    <svg className="auth-art" viewBox="0 0 480 180" role="presentation" aria-hidden="true" focusable="false">
      <g fill="none" stroke="#2a4066" strokeWidth="1">
        {[80, 160, 240, 320, 400].map((x) => <line key={x} x1={x} y1="12" x2={x} y2="168" />)}
      </g>
      <rect x="40" y="26" width="400" height="16" rx="3" fill="#3b6fe0" />
      <rect x="120" y="62" width="130" height="16" rx="3" fill="#2a4a8f" />
      <rect x="170" y="98" width="210" height="16" rx="3" fill="#5b8def" />
      <rect x="290" y="134" width="120" height="16" rx="3" fill="#1f3a6e" />
      <line x1="300" y1="8" x2="300" y2="172" stroke="#e6edf8" strokeWidth="1.5" strokeDasharray="5 5" />
    </svg>
  );
}

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  // React 19 resets the form after an action: the e-mail is controlled so it survives a failed attempt.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!state?.error) return;
    setPassword(''); // a wrong password is cleared…
    passwordRef.current?.focus(); // …and the cursor goes back to it
  }, [state]);
  return (
    <div className="auth">
      <aside className="auth-brand">
        <div className="auth-top">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">A</span>
            <span>Cockpit de Auditoria</span>
          </div>
          <h2>Auditoria contratual com números que se explicam</h2>
          <p>Cálculos determinísticos de vigência, preço e saldo, com a memória de cálculo e a cláusula literal ao lado. A IA apenas redige a minuta, sempre com aprovação humana.</p>
          <TimelineArt />
        </div>
        <ul className="auth-points" aria-label="Destaques">
          <li>Vigência e preço pela data de execução</li>
          <li>Isolamento por regional</li>
          <li>IA sempre com aprovação humana</li>
        </ul>
      </aside>

      <main className="auth-main">
        <div className="auth-mobile-brand brand">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span>Cockpit de Auditoria</span>
        </div>
        <form action={action} className="auth-form">
          <h1>Entrar</h1>

          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" required autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="password">Senha</label>
            <div className="pw">
              <input id="password" name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" ref={passwordRef} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls="password" aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>
                {show ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </div>

          {state?.error && <p role="alert" className="auth-error">{state.error}</p>}

          <button className="primary" disabled={pending} aria-busy={pending}>
            {pending && <span className="spinner" aria-hidden="true" />}
            {pending ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <p className="auth-footer">Acesso restrito a usuários autorizados</p>
      </main>
    </div>
  );
}
