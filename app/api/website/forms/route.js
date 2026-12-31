import { clientIp } from '@/lib/rate-limit';
import { takeInquiry } from '@/lib/website/server/inquiries';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 60_000;

// POST /api/website/forms: PUBLIC, no auth. One filled-in form of the live website.
export async function POST(request) {
  let input;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES) throw new Error('too long');
    input = JSON.parse(text);
    if (!input || typeof input !== 'object') throw new Error('not an object');
  } catch {
    return Response.json({ ok: false, message: 'This could not be read.' }, { status: 400 });
  }
  const { status, body } = await takeInquiry(input, clientIp(request));
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
