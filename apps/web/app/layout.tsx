import type { Metadata } from 'next';
import './styles/base.css';
import './styles/login.css';
import './styles/queue.css';
import './styles/select.css';
import './styles/workspace.css';
import './styles/timeline.css';
import './styles/contract.css';

export const metadata: Metadata = { title: 'Cockpit de Auditoria de Contratos' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
