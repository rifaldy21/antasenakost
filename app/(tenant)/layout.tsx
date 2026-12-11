import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { BottomNav, Sidebar, Topbar } from '@/components/Sidebar';
import RegisterSW from '@/components/RegisterSW';
import { RoleProvider } from '@/components/RoleProvider';
import { getRoleDef } from '@/lib/session';

export default function TenantLayout({ children }: { children: ReactNode }) {
  const def = getRoleDef();
  if (def.id !== 'tenant') redirect('/dashboard');
  return (
    <RoleProvider def={def}>
      <div className="shell">
        <Sidebar />
        <main className="main">
          <Topbar />
          <RegisterSW />
          {children}
        </main>
        <BottomNav />
      </div>
    </RoleProvider>
  );
}
