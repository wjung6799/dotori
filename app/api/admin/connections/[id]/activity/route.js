import { adminRoute } from '@/lib/workspace/http';
import { listActivity } from '@/lib/workspace/connections';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(async ({ params }) => ({ activity: await listActivity(params.id) }));
