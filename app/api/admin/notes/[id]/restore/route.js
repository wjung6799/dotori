import { adminRoute } from '@/lib/workspace/http';
import { restoreNote } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const POST = adminRoute(({ actor, params }) => restoreNote(actor, params.id));
