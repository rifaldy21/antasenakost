import DashboardView from '@/components/dashboard/DashboardView';

export const metadata = { title: 'Dashboard' };

/** S6-02/03: angka dari API (GET /dashboard, /dashboard/agenda), mengikuti filter properti ?p=. */
export default function Dashboard({ searchParams }: { searchParams: { ditolak?: string } }) {
  return <DashboardView denied={searchParams.ditolak} />;
}
