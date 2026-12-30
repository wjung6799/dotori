import { addReadyMade, listDashboards, readyMade } from '@/lib/workspace/dashboards';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(async () => ({
  dashboards: await listDashboards(),
  readyMade: readyMade(),
}));

// Adds one of the ready-made dashboards. Others are written by an AI app, through /mcp.
export const POST = adminRoute(async ({ actor, body }) => addReadyMade(actor, (await body()).readyMade));
