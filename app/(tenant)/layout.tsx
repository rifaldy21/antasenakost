import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { BottomNav, Sidebar, Topbar } from '@/components/Sidebar';
import RegisterSW from '@/components/RegisterSW';
import ResponsiveTables from '@/components/ResponsiveTables';
import { RoleProvider } from '@/components/RoleProvider';
import { getRoleDef } from '@/lib/session';

export default async function TenantLayout({ children }: { children: ReactNode }) {
  const def = await getRoleDef();
  if (def.id !== 'tenant') redirect('/dashboard');
  return (
    <RoleProvider def={def}>
      <div className="shell">
        <Sidebar />
        <main className="main">
          <Topbar />
          <RegisterSW />
          <ResponsiveTables />
          {children}
        </main>
        <BottomNav />
      </div>
    </RoleProvider>
  );
}
