import Link from 'next/link';
import { getMe } from '@/lib/api';
import { ROLE } from '@/lib/format';
import { logout } from '../login/actions';

export default async function Shell({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  return (
    <>
      <header className="topbar">
        <Link href="/exceptions"><strong>Cockpit de Auditoria</strong></Link>
        <div className="who">
          <span>
            {me.name} · {ROLE[me.role]} · {me.regional ?? 'Todas as regionais'}
          </span>
          <form action={logout}><button>Sair</button></form>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
