import { listVersions, restoreDraft } from '@/lib/website/server/website';
import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(() => listVersions());

// Puts the draft back to how it was at a version, or when a release was made.
export const POST = adminRoute(async ({ actor, body }) => {
  const { version, release } = await body();
  if (!Number.isInteger(version) && !Number.isInteger(release)) throw invalid('Choose a version first.');
  return restoreDraft(actor, { version, release });
});
