import { discardDraft, publishDraft, reviewDraft } from '@/lib/workspace/dashboards';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

// What is waiting, and what would change.
export const GET = adminRoute(({ params }) => reviewDraft(params.id));

// Publish. `revision` is the one the person has looked at.
export const POST = adminRoute(async ({ actor, params, body }) =>
  publishDraft(actor, params.id, (await body()).revision),
);

export const DELETE = adminRoute(({ actor, params, query }) =>
  discardDraft(actor, params.id, Number(query.get('revision'))),
);
