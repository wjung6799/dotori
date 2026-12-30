import '@/components/workspace/workspace.css';
import '@/components/workspace/dashboard/dashboard.css';
import './dashboards.css';
import { redirect } from 'next/navigation';
import { Toaster } from '@/components/workspace/ui';
import { getAdminUser } from '@/lib/auth-helpers';

export const metadata = { title: 'Dashboards' };

export default async function DashboardsLayout({ children }) {
  if (!(await getAdminUser())) redirect('/login?callbackUrl=/admin/dashboards');
  return (
    <div className="ws dashboards">
      {children}
      <Toaster />
    </div>
  );
}
