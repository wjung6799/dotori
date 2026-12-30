import { adminRoute } from '@/lib/workspace/http';
import { disconnect, updateConnection } from '@/lib/workspace/connections';

export const dynamic = 'force-dynamic';

export const PATCH = adminRoute(async ({ actor, params, body }) =>
  updateConnection(actor, params.id, await body()),
);
export const DELETE = adminRoute(async ({ params }) => disconnect(params.id));
