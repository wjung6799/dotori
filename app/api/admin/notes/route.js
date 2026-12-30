import { adminRoute } from '@/lib/workspace/http';
import { createNote, listNotes } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ actor }) => listNotes(actor));

export const POST = adminRoute(async ({ actor, body }) => {
  const { title, icon, parentId, blocks } = await body();
  return createNote(actor, { title, icon, parentId, blocks });
});
