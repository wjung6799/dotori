import dbConnect from '@/lib/db';
import Enrollment from '@/lib/models/Enrollment';
import Class from '@/lib/models/Class'; // registers the Class model for populate()
import { unbilledSeatIds } from '@/lib/invoicing';
import { getCurrentUser, unauthorized } from '@/lib/auth-helpers';
import { familyIdOf } from '@/lib/family';

export const dynamic = 'force-dynamic';

// GET /api/family/enrollments
// A seat with no live bill (not sent yet, or cancelled) comes back with
// invoicePending and no amount: the price can still change before one goes out.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    await dbConnect();
    void Class; // ensure model is registered before populate
    const familyId = familyIdOf(user);
    const enrollments = await Enrollment.find({ userId: familyId })
      // priceOptions name other families' students and prices.
      .populate('classId', '-priceOptions')
      .sort({ enrolledAt: -1 });
    const unbilled = await unbilledSeatIds(familyId);
    return Response.json({
      enrollments: enrollments.map((e) => {
        const row = e.toObject();
        if (!unbilled.has(String(e._id)) || e.paymentStatus !== 'pending') return row;
        return { ...row, amountPaid: null, invoicePending: true };
      }),
    });
  } catch (err) {
    console.error('Enrollments fetch error:', err);
    return Response.json({ error: 'Failed to fetch enrollments.' }, { status: 500 });
  }
}
