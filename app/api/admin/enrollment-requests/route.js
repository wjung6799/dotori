import dbConnect from '@/lib/db';
import EnrollmentRequest from '@/lib/models/EnrollmentRequest';
import Enrollment from '@/lib/models/Enrollment';
import Class from '@/lib/models/Class';
import User from '@/lib/models/User';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

// GET /api/admin/enrollment-requests?status=pending
// The office's queue of placement requests, from instructors and from families
// asking for a seat themselves. Pending first, because that is the status
// someone has to act on. The waitlist comes oldest first: whoever has waited
// longest is next in line when a seat opens.
export async function GET(request) {
  if (!(await getAdminUser())) return forbidden();

  await dbConnect();
  void Class;
  void User;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const filter = ['pending', 'waitlist', 'approved', 'declined'].includes(status) ? { status } : {};

  const requests = await EnrollmentRequest.find(filter)
    .populate('classId', 'name schedule quarter price capacity')
    .populate('userId', 'firstName lastName name email phone students')
    .sort(status === 'waitlist' ? { createdAt: 1 } : { status: 1, createdAt: -1 })
    .limit(300)
    .lean();

  // Seats taken per class, counted the way approval counts them, so a request
  // that waits shows whether there is room for it right now.
  const liveClassIds = requests
    .filter((r) => r.status === 'pending' || r.status === 'waitlist')
    .map((r) => r.classId?._id)
    .filter(Boolean);
  const seatedRows = liveClassIds.length
    ? await Enrollment.aggregate([
        { $match: { classId: { $in: liveClassIds }, paymentStatus: { $in: ['pending', 'paid'] } } },
        { $group: { _id: '$classId', n: { $sum: 1 } } },
      ])
    : [];
  const seatedBy = new Map(seatedRows.map((row) => [String(row._id), row.n]));

  return Response.json({
    requests: requests.map((r) => ({
      id: String(r._id),
      // Older requests predate the field and lean() skips defaults.
      source: r.source || 'tutor',
      tutorName: r.tutorName,
      studentName: r.studentName,
      note: r.note,
      status: r.status,
      declineReason: r.declineReason,
      waitlistNote: r.waitlistNote || '',
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      decidedBy: r.decidedBy,
      family: {
        id: String(r.userId?._id || ''),
        name:
          [r.userId?.firstName, r.userId?.lastName].filter(Boolean).join(' ') ||
          r.userId?.name ||
          r.userId?.email ||
          'Unknown family',
        email: r.userId?.email || '',
      },
      class: {
        id: String(r.classId?._id || ''),
        name: r.classId?.name || 'Class',
        schedule: r.classId?.schedule || '',
        quarter: r.classId?.quarter || '',
        priceCents: Math.round(Number(r.classId?.price || 0) * 100),
        capacity: r.classId?.capacity ?? 0,
        seated: seatedBy.get(String(r.classId?._id || '')) || 0,
      },
    })),
    pendingCount: await EnrollmentRequest.countDocuments({ status: 'pending' }),
    waitlistCount: await EnrollmentRequest.countDocuments({ status: 'waitlist' }),
  });
}
