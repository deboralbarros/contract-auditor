'use client';
import { useActionState, useState } from 'react';
import { login } from './actions';

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  return (
    <div className="auth">
      <aside className="auth-brand" aria-hidden="false">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span>Cockpit de Auditoria</span>
        </div>
        <div className="auth-pitch">
          <h2>Auditoria contratual com números que se explicam</h2>
          <p>Cálculos determinísticos de vigência, preço e saldo, com a memória de cálculo e a cláusula literal ao lado. A IA apenas redige a minuta, sempre com aprovação humana.</p>
        </div>
      </aside>

      <main className="auth-main">
        <form action={action} className="auth-form" noValidate={false}>
          <h1>Entrar</h1>
          <p className="muted">Acesse com o seu usuário institucional.</p>

          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" required autoComplete="username" autoFocus />
          </div>

          <div className="field">
            <label htmlFor="password">Senha</label>
            <div className="pw">
              <input id="password" name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" />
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
      </main>
    </div>
  );
}
