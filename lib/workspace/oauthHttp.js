// How the sign-in endpoints for AI apps answer: JSON that any web page may read, because nothing
// in them depends on who is signed in to the console.
import { OAuthError } from '@modelcontextprotocol/server';
import { clientIp, rateLimit } from '@/lib/rate-limit';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
};

export const answer = (body, status = 200) => Response.json(body, { status, headers: HEADERS });
export const preflight = () => new Response(null, { status: 204, headers: HEADERS });

/** Runs one endpoint, with a limit per address and errors in the form OAuth prescribes. */
export const oauthRoute =
  (name, run, status = 200) =>
  async (request) => {
    if (!rateLimit(`${name}:${clientIp(request)}`, { max: 60, windowMs: 60_000 }).ok)
      return answer({ error: 'slow_down', error_description: 'Too many requests. Wait a minute.' }, 429);
    try {
      return answer(await run(request), status);
    } catch (error) {
      if (error instanceof OAuthError)
        return answer(
          { error: error.code, error_description: error.message },
          error.code === 'invalid_client' ? 401 : 400,
        );
      console.error(`${name} failed:`, error);
      return answer({ error: 'server_error', error_description: 'Something went wrong. Try again.' }, 500);
    }
  };
