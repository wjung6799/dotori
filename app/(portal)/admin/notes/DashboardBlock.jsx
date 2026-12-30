'use client';

import Link from 'next/link';

// Filled in with the dashboards themselves.
export default function DashboardBlock({ dashboardId }) {
  return (
    <Link href={`/admin/dashboards/${dashboardId}`} contentEditable={false} className="note-link">
      <span className="ico">📊</span>
      <span className="name">Dashboard</span>
    </Link>
  );
}
