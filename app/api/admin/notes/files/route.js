import { saveFile } from '@/lib/workspace/files';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const POST = adminRoute(async ({ actor, request }) =>
  saveFile(actor, (await request.formData()).get('file')),
);
