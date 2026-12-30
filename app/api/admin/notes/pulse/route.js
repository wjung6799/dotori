import { adminRoute } from '@/lib/workspace/http';
import { pulse } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ query }) => pulse(query.get('note')));
