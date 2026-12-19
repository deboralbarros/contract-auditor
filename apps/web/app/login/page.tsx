'use client';
import { useActionState } from 'react';
import { login } from './actions';

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <main className="login">
      <form action={action} className="card">
        <h1>Cockpit de Auditoria</h1>
        <p className="muted">Entre com seu usuário. Em desenvolvimento a senha dos usuários de teste é <code>senha123</code>.</p>
        <label>
          E-mail
          <input name="email" type="email" required autoComplete="username" placeholder="gestor.sul@auditor.local" />
        </label>
        <label>
          Senha
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        {state?.error && <p role="alert" className="error">{state.error}</p>}
        <button className="primary" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}
