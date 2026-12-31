import { takeDown } from '@/lib/website/server/publish';
import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const POST = adminRoute(async ({ actor, body }) => {
  const { pageId, tableId, rowId } = await body();
  const named = (id) => typeof id === 'string' && id.length > 0;
  if (!named(pageId) && !(named(tableId) && named(rowId))) throw invalid('Choose a page or a row first.');
  return takeDown(actor, { pageId, tableId, rowId });
});
