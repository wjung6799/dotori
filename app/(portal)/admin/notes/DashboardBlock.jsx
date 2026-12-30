'use client';

import LiveDashboard from '@/components/workspace/dashboard/LiveDashboard';

/** A dashboard inside a note, with the numbers of this moment and its own filters. */
export default function DashboardBlock({ dashboardId }) {
  return (
    <div contentEditable={false} className="note-dashboard">
      <LiveDashboard id={dashboardId} named />
    </div>
  );
}
