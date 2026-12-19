import Link from 'next/link';
import { getMe } from '@/lib/api';
import { ROLE } from '@/lib/format';
import { logout } from '@/app/login/actions';

/** Authenticated page frame: fixed top bar with the product, the user's role and regional, and sign-out. */
export async function Shell({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  return (
    <>
      <header className="topbar">
        <div className="brand">
          <Link href="/exceptions" className="brand" aria-label="Cockpit de Auditoria, ir para a fila de exceções">
            <span className="brand-mark" aria-hidden="true">A</span>
            <span>Cockpit de Auditoria</span>
          </Link>
          <nav className="nav" aria-label="Navegação principal">
            <Link href="/exceptions">Exceções</Link>
          </nav>
        </div>
        <div className="who">
          <div className="who-id">
            <span className="who-name">{me.name}</span>
            <span className="who-meta">{ROLE[me.role]} · {me.regional ?? 'Todas as regionais'}</span>
          </div>
          <form action={logout}><button>Sair</button></form>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
