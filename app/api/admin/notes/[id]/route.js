import { adminRoute } from '@/lib/workspace/http';
import { deleteForever, getNote, moveNote, starNote, trashNote, updateNote } from '@/lib/workspace/notes';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(({ actor, params }) => getNote(actor, params.id));

// One change at a time: { starred }, { move: { parentId, beforeId } } or { title, icon, wide }.
export const PATCH = adminRoute(async ({ actor, params, body }) => {
  const change = await body();
  if (change.starred !== undefined) return starNote(actor, params.id, change.starred);
  if (change.move) return moveNote(actor, params.id, change.move);
  return updateNote(actor, params.id, change);
});

// To the trash. With ?forever=1, out of the trash for good.
export const DELETE = adminRoute(({ actor, params, query }) =>
  query.get('forever') === '1' ? deleteForever(actor, params.id) : trashNote(actor, params.id),
);
