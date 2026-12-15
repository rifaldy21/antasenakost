import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { BottomNav, Sidebar, Topbar } from '@/components/Sidebar';
import RegisterSW from '@/components/RegisterSW';
import ResponsiveTables from '@/components/ResponsiveTables';
import { RoleProvider } from '@/components/RoleProvider';
import { getRole, getUid } from '@/lib/session';

export default function AppLayout({ children }: { children: ReactNode }) {
  const role = getRole();
  if (role === 'tenant') redirect('/portal');
  return (
    <RoleProvider role={role} uid={getUid()}>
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
