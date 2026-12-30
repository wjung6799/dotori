import { OAuthError, OAuthErrorCode } from '@modelcontextprotocol/server';
import { registerClient } from '@/lib/workspace/oauth';
import { oauthRoute, preflight } from '@/lib/workspace/oauthHttp';

export const dynamic = 'force-dynamic';

// POST /oauth/register: an AI app introduces itself before it sends someone to sign in.
export const POST = oauthRoute(
  'oauth-register',
  async (request) => {
    const body = await request.json().catch(() => {
      throw new OAuthError(OAuthErrorCode.InvalidClientMetadata, 'The request is not JSON.');
    });
    return registerClient(body);
  },
  201,
);
export const OPTIONS = preflight;
