import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { BottomNav, Sidebar, Topbar } from '@/components/Sidebar';
import OfflineSync from '@/components/OfflineSync';
import RegisterSW from '@/components/RegisterSW';
import ResponsiveTables from '@/components/ResponsiveTables';
import { RoleProvider } from '@/components/RoleProvider';
import { getRoleDef } from '@/lib/session';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const def = await getRoleDef();
  if (def.id === 'tenant') redirect('/portal');
  return (
    <RoleProvider def={def}>
      <div className="shell">
        <Sidebar />
        <main className="main">
          <Topbar />
          <RegisterSW />
          <ResponsiveTables />
          <OfflineSync />
          {children}
        </main>
        <BottomNav />
      </div>
    </RoleProvider>
  );
}
