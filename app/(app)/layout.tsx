import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { BottomNav, Sidebar, Topbar } from '@/components/Sidebar';
import OfflineSync from '@/components/OfflineSync';
import RegisterSW from '@/components/RegisterSW';
import { RoleProvider } from '@/components/RoleProvider';
import { getRoleDef } from '@/lib/session';

export default function AppLayout({ children }: { children: ReactNode }) {
  const def = getRoleDef();
  if (def.id === 'tenant') redirect('/portal');
  return (
    <RoleProvider def={def}>
      <div className="shell">
        <Sidebar />
        <main className="main">
          <Topbar />
          <RegisterSW />
          <OfflineSync />
          {children}
        </main>
        <BottomNav />
      </div>
    </RoleProvider>
  );
}
