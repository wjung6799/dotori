import { switchWebsite } from '@/lib/website/server/publish';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const POST = adminRoute(async ({ actor, body }) => switchWebsite(actor, (await body()).on));
