// What every console route for notes, dashboards and AI connections has in common:
// an office login, JSON in and out, and errors the screens can show as they are.
import { forbidden, getAdminUser } from '@/lib/auth-helpers';
import { errorBody, invalid } from './errors.js';

export const nameOf = (user) =>
  [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.name || user?.email || 'Office';

export const actorFor = (user) => ({ userId: user._id, name: nameOf(user), via: 'web', with: '' });

/** run({ actor, request, params, query, body }) returns the JSON to answer with, or a Response. */
export const adminRoute = (run) => async (request, context) => {
  const user = await getAdminUser();
  if (!user) return forbidden();
  try {
    const params = (await context?.params) ?? {};
    const query = new URL(request.url).searchParams;
    const body = async () => {
      try {
        return (await request.json()) ?? {};
      } catch {
        throw invalid('The request is not readable.');
      }
    };
    const result = await run({ actor: actorFor(user), user, request, params, query, body });
    return result instanceof Response
      ? result
      : Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const { status, error: detail } = errorBody(error);
    return Response.json({ error: detail }, { status });
  }
};
