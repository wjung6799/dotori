import { pulse } from '@/lib/website/server/website';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(() => pulse());
