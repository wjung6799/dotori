import { deleteForever, getDashboard, renameDashboard, trashDashboard } from '@/lib/workspace/dashboards';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ params }) => getDashboard(params.id));

export const PATCH = adminRoute(async ({ actor, params, body }) =>
  renameDashboard(actor, params.id, await body()),
);

// To the trash. With ?forever=1, out of the trash for good.
export const DELETE = adminRoute(({ actor, params, query }) =>
  query.get('forever') === '1' ? deleteForever(actor, params.id) : trashDashboard(actor, params.id),
);
