import { originOf, serverMetadata } from '@/lib/workspace/oauth';
import { answer, preflight } from '@/lib/workspace/oauthHttp';

export const dynamic = 'force-dynamic';

export const GET = (request) => answer(serverMetadata(originOf(request.headers)));
export const OPTIONS = preflight;
