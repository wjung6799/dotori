import { adminRoute } from '@/lib/workspace/http';
import { searchNotes } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(async ({ actor, query }) => ({
  results: await searchNotes(actor, query.get('q')),
}));
