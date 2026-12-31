import { liveSite } from '@/lib/website/server/live';

export const dynamic = 'force-dynamic';

// GET /api/website/live: for middleware.js. Whether visitors get the website made in the editor.
export async function GET() {
  return Response.json({ on: Boolean(await liveSite()) }, { headers: { 'Cache-Control': 'no-store' } });
}
