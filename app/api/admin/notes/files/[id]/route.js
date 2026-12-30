import { readFile } from '@/lib/workspace/files';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ params }) => readFile(params.id));
