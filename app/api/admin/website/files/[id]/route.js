import { removeFile } from '@/lib/website/server/files';
import { usesOfFile } from '@/lib/website/server/publish';
import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

// A file that is still shown somewhere, or would be again after going back, stays.
export const DELETE = adminRoute(async ({ params }) => {
  const used = await usesOfFile(params.id);
  if (used) throw invalid(`This file is still used in ${used}.`);
  return removeFile(params.id);
});
