import dbConnect from '@/lib/db';
import Message, { MESSAGE_SUBJECT_MAX, MESSAGE_BODY_MAX } from '@/lib/models/Message';
import { getCurrentUser, unauthorized } from '@/lib/auth-helpers';
import { familyIdOf, familyAccountOf } from '@/lib/family';
import { sendFamilyMessageAlert } from '@/lib/mailer';

export const dynamic = 'force-dynamic';

// A signed-in family writing to the office, and reading what the office wrote
// back. The public contact form (/api/contact) is for people the school does
// not know yet; this one already knows who is asking, keeps the question and
// its answer together, and shows both to every parent of the family.

// More unanswered messages than this from one family and the office has not
// caught up yet; another one would not be read any sooner.
const MAX_UNANSWERED = 20;

const SCHOOL_EMAIL = process.env.CONTACT_EMAIL || 'info@dotorischool.org';

const displayName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.name || '';

function serialize(m) {
  return {
    id: String(m._id),
    subject: m.subject,
    body: m.body,
    status: m.status,
    reply: m.reply || '',
    repliedAt: m.repliedAt,
    authorName: m.authorName || '',
    createdAt: m.createdAt,
  };
}

// GET /api/family/messages: this family's messages, newest first.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  await dbConnect();
  const messages = await Message.find({ userId: familyIdOf(user) })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return Response.json({ messages: messages.map(serialize) });
}

// POST /api/family/messages  body { subject?, body }
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const body = (input?.body || '').toString().trim();
  if (!body) return Response.json({ error: 'Write your message first.' }, { status: 400 });
  if (body.length > MESSAGE_BODY_MAX) {
    return Response.json(
      { error: `That message is too long. Please keep it under ${MESSAGE_BODY_MAX.toLocaleString('en-US')} characters.` },
      { status: 400 },
    );
  }
  // A message without a subject is filed under its own first words.
  const firstLine = body.split('\n')[0].trim();
  const subject = ((input?.subject || '').toString().trim() || firstLine.slice(0, 60)).slice(0, MESSAGE_SUBJECT_MAX);

  await dbConnect();
  const family = await familyAccountOf(user);
  const familyId = family._id;

  const unanswered = await Message.countDocuments({ userId: familyId, status: 'new' });
  if (unanswered >= MAX_UNANSWERED) {
    return Response.json(
      { error: 'The office has not answered your earlier messages yet. Please wait for a reply, or call the school.' },
      { status: 429 },
    );
  }

  const authorName = displayName(user) || user.email;
  const created = await Message.create({
    userId: familyId,
    authorId: user._id,
    authorName,
    subject,
    body,
  });

  // Best-effort: the message is already saved and counted on the office's
  // sidebar, so a mail outage must not tell the family it failed.
  try {
    await sendFamilyMessageAlert({
      to: SCHOOL_EMAIL,
      familyName: authorName,
      email: user.email,
      phone: user.phone || family.phone || '',
      subject,
      body,
      siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
    });
  } catch (err) {
    console.error('Family message alert failed:', String(created._id), err?.message || err);
  }

  return Response.json({ ok: true, message: serialize(created) }, { status: 201 });
}
