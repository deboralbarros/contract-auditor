import Link from 'next/link';

/** Also what a user of another regional sees: the same screen as for a record that does not exist. */
export default function NotFound() {
  return (
    <main className="page">
      <div className="card state">
        <div className="state-icon" aria-hidden="true">?</div>
        <h1>Registro não encontrado</h1>
        <p className="muted">Ele não existe ou você não tem acesso a ele.</p>
        <p><Link href="/exceptions">← Voltar à fila de exceções</Link></p>
      </div>
    </main>
  );
}
