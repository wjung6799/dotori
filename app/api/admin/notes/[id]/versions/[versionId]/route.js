import { adminRoute } from '@/lib/workspace/http';
import { getVersion, restoreVersion } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ params }) => getVersion(params.id, params.versionId));
export const POST = adminRoute(({ actor, params }) => restoreVersion(actor, params.id, params.versionId));
