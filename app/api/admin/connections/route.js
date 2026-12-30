import { adminRoute } from '@/lib/workspace/http';
import { createKey, listConnections } from '@/lib/workspace/connections';
import { mcpUrl, originOf } from '@/lib/workspace/oauth';

export const dynamic = 'force-dynamic';

// GET /api/admin/connections: every AI app that can get in, and the address to connect to.
export const GET = adminRoute(async ({ actor, request }) => ({
  url: mcpUrl(originOf(request.headers)),
  connections: await listConnections(actor),
}));

// POST /api/admin/connections: makes an access key. The answer is the only time it is shown.
export const POST = adminRoute(async ({ actor, body }) => createKey(actor, await body()));
