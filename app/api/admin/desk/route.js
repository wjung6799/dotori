import { getDesk } from '@/lib/workspace/desk';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ actor }) => getDesk(actor));
