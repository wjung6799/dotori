import { listReleases, prepareRelease } from '@/lib/website/server/publish';
import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(() => listReleases());

// Fixes what is about to be published. Nothing goes online yet.
export const POST = adminRoute(async ({ actor, body }) => {
  const { version, restore, summary } = await body();
  if (restore !== undefined && !Number.isInteger(restore)) throw invalid('Choose a release first.');
  return prepareRelease(actor, { version, restore: restore ?? null, summary });
});
