import { dropRelease, publishRelease, reviewRelease } from '@/lib/website/server/publish';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ params }) => reviewRelease(params.id));

// Publishes it: the one request that changes what visitors see.
export const POST = adminRoute(async ({ actor, params, body }) =>
  publishRelease(actor, params.id, (await body()).hash),
);

export const DELETE = adminRoute(({ actor, params }) => dropRelease(actor, params.id));
