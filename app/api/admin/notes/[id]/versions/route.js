import { adminRoute } from '@/lib/workspace/http';
import { listVersions } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(async ({ params }) => ({ versions: await listVersions(params.id) }));
