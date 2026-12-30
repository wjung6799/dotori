import { recordsBehind } from '@/lib/workspace/dashboards';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

// The records a number was made from. A POST because the list of ids can be long; it changes nothing.
export const POST = adminRoute(async ({ body }) => {
  const { source, ids } = await body();
  return recordsBehind(source, ids);
});
