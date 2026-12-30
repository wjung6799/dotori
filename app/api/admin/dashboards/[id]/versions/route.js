import { listVersions } from '@/lib/workspace/dashboards';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(async ({ params }) => ({ versions: await listVersions(params.id) }));
