import { adminRoute } from '@/lib/workspace/http';
import { duplicateNote } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const POST = adminRoute(({ actor, params }) => duplicateNote(actor, params.id));
