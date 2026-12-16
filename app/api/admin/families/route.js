import dbConnect from '@/lib/db';
import User from '@/lib/models/User';
import Enrollment from '@/lib/models/Enrollment';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

// GET /api/admin/families
// One row per family account. A second parent's login is not a family of its
// own: it is listed under the family it is linked to (`guardians`), so every
// picker that reads this list only ever offers the family's own account.
export async function GET() {
  if (!(await getAdminUser())) return forbidden();

  try {
    await dbConnect();
    const [users, linked] = await Promise.all([
      User.find({ role: 'family', familyId: null }).select('-passwordHash').sort({ createdAt: -1 }),
      User.find({ role: 'family', familyId: { $ne: null } })
        .select('firstName lastName name email phone familyId createdAt')
        .sort({ createdAt: 1 })
        .lean(),
    ]);
    const guardiansOf = new Map();
    for (const g of linked) {
      const key = String(g.familyId);
      if (!guardiansOf.has(key)) guardiansOf.set(key, []);
      guardiansOf.get(key).push(g);
    }
    const withCounts = await Promise.all(
      users.map(async (u) => {
        const enrollmentCount = await Enrollment.countDocuments({ userId: u._id });
        return { ...u.toObject(), enrollmentCount, guardians: guardiansOf.get(String(u._id)) || [] };
      }),
    );
    return Response.json({ families: withCounts });
  } catch (err) {
    console.error('Families fetch error:', err);
    return Response.json({ error: 'Failed to fetch families.' }, { status: 500 });
  }
}
