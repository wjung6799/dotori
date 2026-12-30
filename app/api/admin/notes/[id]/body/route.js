import { adminRoute } from '@/lib/workspace/http';
import { saveBody, setAside } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const PUT = adminRoute(async ({ actor, params, body }) => {
  const { baseVersion, blocks } = await body();
  return saveBody(actor, params.id, { baseVersion, blocks });
});

// The draft that lost in an editing conflict, kept in the history.
export const POST = adminRoute(async ({ actor, params, body }) => {
  const { blocks, whose } = await body();
  return setAside(actor, params.id, { blocks, whose });
});
