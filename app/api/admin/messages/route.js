import dbConnect from '@/lib/db';
import Message from '@/lib/models/Message';
import User from '@/lib/models/User';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

const STATUSES = ['new', 'answered', 'closed'];

// GET /api/admin/messages?status=new
// What families wrote to the office from their portal. New ones come oldest
// first, so whoever has waited longest is answered first; the rest are history
// and come newest first.
export async function GET(request) {
  if (!(await getAdminUser())) return forbidden();

  await dbConnect();
  void User;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const filter = STATUSES.includes(status) ? { status } : {};

  const messages = await Message.find(filter)
    .populate('userId', 'firstName lastName name email phone')
    .sort(status === 'new' ? { createdAt: 1 } : { createdAt: -1 })
    .limit(200)
    .lean();

  return Response.json({
    messages: messages.map((m) => ({
      id: String(m._id),
      subject: m.subject,
      body: m.body,
      status: m.status,
      reply: m.reply || '',
      repliedBy: m.repliedBy || '',
      repliedAt: m.repliedAt,
      closedBy: m.closedBy || '',
      closedAt: m.closedAt,
      authorName: m.authorName || '',
      createdAt: m.createdAt,
      family: {
        id: String(m.userId?._id || ''),
        name:
          [m.userId?.firstName, m.userId?.lastName].filter(Boolean).join(' ') ||
          m.userId?.name ||
          m.userId?.email ||
          'Unknown family',
        email: m.userId?.email || '',
        phone: m.userId?.phone || '',
      },
    })),
    newCount: await Message.countDocuments({ status: 'new' }),
  });
}
