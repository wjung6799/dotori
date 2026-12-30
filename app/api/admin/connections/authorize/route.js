import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';
import { answerRequest, originOf } from '@/lib/workspace/oauth';

export const dynamic = 'force-dynamic';

// POST /api/admin/connections/authorize: the person pressed Connect or Cancel on the
// page an AI app sent them to. Answers with the address to go back to.
export const POST = adminRoute(async ({ actor, request, body }) => {
  const { params, allow, access } = await body();
  const result = await answerRequest(actor, params ?? {}, originOf(request.headers), {
    allow: allow === true,
    access,
  });
  if (!result.redirect) throw invalid(result.problem);
  return { redirect: result.redirect };
});
