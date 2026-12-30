import { adminRoute } from '@/lib/workspace/http';
import { listTrash } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(async () => ({ notes: await listTrash() }));
