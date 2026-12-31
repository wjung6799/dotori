import { changeWebsite, getWebsite } from '@/lib/website/server/website';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(() => getWebsite());

// Changes the draft. Visitors notice nothing of it.
export const POST = adminRoute(async ({ actor, body }) => {
  const { baseVersion, operations, dryRun } = await body();
  return changeWebsite(actor, { baseVersion, operations, dryRun: dryRun === true });
});
