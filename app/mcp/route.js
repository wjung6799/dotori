import {
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
} from '@modelcontextprotocol/server';
import { rateLimit } from '@/lib/rate-limit';
import { connectionFor } from '@/lib/workspace/connections';
import { createServer } from '@/lib/workspace/mcp/server';
import { APP_HOSTS, mcpUrl, originOf } from '@/lib/workspace/oauth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Where Claude and other AI apps connect to the office's notes and records. Every
// request brings an access key or a token from signing in; there are no cookies here.

const handler = createMcpHandler(({ authInfo }) => createServer(authInfo.extra), { responseMode: 'json' });

async function serve(request) {
  const origin = originOf(request.headers);
  // Someone opened the address in a browser. The page about connecting explains what it is for.
  if (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'))
    return Response.redirect(`${origin}/admin/connections`, 302);

  const from = request.headers.get('origin');
  if (from && from !== origin && !APP_HOSTS.some((host) => from === `https://${host}`))
    return Response.json({ error: 'Requests from this website are not accepted.' }, { status: 403 });

  const resource = new URL(mcpUrl(origin));
  const auth = await requireBearerAuth({
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
    verifier: {
      async verifyAccessToken(token) {
        const found = await connectionFor(token);
        if (!found)
          throw new OAuthError(
            OAuthErrorCode.InvalidToken,
            'This access key or sign-in is not valid any more. Connect again from Dotori, under AI connections.',
          );
        return {
          token,
          clientId: found.actor.connection.id,
          scopes: [],
          expiresAt: Math.floor(found.expiresAt.getTime() / 1000),
          resource,
          extra: { actor: found.actor, origin },
        };
      },
    },
  })(request);
  if (auth instanceof Response) return auth;

  if (!rateLimit(`mcp:${auth.clientId}`, { max: 300, windowMs: 60_000 }).ok)
    return Response.json(
      { error: 'Too many requests. Wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  return handler.fetch(request, { authInfo: auth });
}

export { serve as GET, serve as POST, serve as DELETE };
