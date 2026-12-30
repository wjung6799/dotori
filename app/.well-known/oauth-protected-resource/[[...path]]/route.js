import { mcpUrl, originOf } from '@/lib/workspace/oauth';
import { answer, preflight } from '@/lib/workspace/oauthHttp';

export const dynamic = 'force-dynamic';

// Tells an AI app that was refused at /mcp where its person can sign in.
export async function GET(request, { params }) {
  const { path } = await params;
  if (path && path.join('/') !== 'mcp') return answer({ error: 'not_found' }, 404);
  const origin = originOf(request.headers);
  return answer({
    resource: mcpUrl(origin),
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    resource_name: 'Dotori',
  });
}
export const OPTIONS = preflight;
