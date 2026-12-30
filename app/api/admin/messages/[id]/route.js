import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Message, { MESSAGE_BODY_MAX } from '@/lib/models/Message';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';
import { familyRecipients } from '@/lib/family';
import { sendFamilyMessageReply } from '@/lib/mailer';

export const dynamic = 'force-dynamic';

// PATCH /api/admin/messages/:id
//   body { action: 'reply', reply, notify? }   answers it (again, if need be)
//   body { action: 'close' }                   settled without a written reply
//   body { action: 'reopen' }                  back to the queue
// The reply is saved first and shows in the family's portal either way; notify
// (on unless told otherwise) also emails it to every parent of the family. The
// office is told when that email did not go.
export async function PATCH(request, { params }) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return Response.json({ error: 'Message not found.' }, { status: 404 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  await dbConnect();
  const message = await Message.findById(id);
  if (!message) return Response.json({ error: 'Message not found.' }, { status: 404 });

  const adminName =
    [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.name || admin.email;

  if (body?.action === 'close') {
    if (message.status === 'closed') {
      return Response.json({ error: 'This message is already closed.' }, { status: 409 });
    }
    message.status = 'closed';
    message.closedBy = adminName;
    message.closedAt = new Date();
    await message.save();
    return Response.json({ ok: true, status: 'closed' });
  }

  if (body?.action === 'reopen') {
    if (message.status !== 'closed') {
      return Response.json({ error: 'Only a closed message can be reopened.' }, { status: 409 });
    }
    // One that was answered before it was closed goes back to answered.
    message.status = message.reply ? 'answered' : 'new';
    message.closedBy = '';
    message.closedAt = null;
    await message.save();
    return Response.json({ ok: true, status: message.status });
  }

  if (body?.action !== 'reply') {
    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  }

  const reply = (body?.reply || '').toString().trim();
  if (!reply) return Response.json({ error: 'Write a reply first.' }, { status: 400 });
  if (reply.length > MESSAGE_BODY_MAX) {
    return Response.json(
      { error: `That reply is too long. Please keep it under ${MESSAGE_BODY_MAX.toLocaleString('en-US')} characters.` },
      { status: 400 },
    );
  }
  const notify = body?.notify !== false;

  message.reply = reply;
  message.status = 'answered';
  message.repliedBy = adminName;
  message.repliedAt = new Date();
  message.closedBy = '';
  message.closedAt = null;
  await message.save();

  let emailed = false;
  if (notify) {
    try {
      const family = await familyRecipients(message.userId);
      if (family.emails.length) {
        await sendFamilyMessageReply({
          to: family.emails,
          parentName: family.greeting,
          subject: message.subject,
          reply,
          siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
        });
        emailed = true;
      }
    } catch (err) {
      console.error('Family message reply email failed', id, err?.message || err);
    }
  }

  return Response.json({ ok: true, status: 'answered', notify, emailed });
}
