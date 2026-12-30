import { restoreVersion } from '@/lib/workspace/dashboards';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const POST = adminRoute(({ actor, params }) => restoreVersion(actor, params.id, params.versionId));
