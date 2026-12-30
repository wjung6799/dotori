import { originOf, exchange } from '@/lib/workspace/oauth';
import { oauthRoute, preflight } from '@/lib/workspace/oauthHttp';

export const dynamic = 'force-dynamic';

// POST /oauth/token: an AI app trades its one-time code, or a refresh token, for access.
export const POST = oauthRoute('oauth-token', async (request) => {
  const form = Object.fromEntries(new URLSearchParams(await request.text()));
  return exchange(form, originOf(request.headers));
});
export const OPTIONS = preflight;
