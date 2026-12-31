import { listFiles, uploadFile } from '@/lib/website/server/files';
import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(() => listFiles());

export const POST = adminRoute(async ({ actor, request }) => {
  const form = await request.formData().catch(() => {
    throw invalid('Choose a file first.');
  });
  return uploadFile(actor, form.get('file'));
});
