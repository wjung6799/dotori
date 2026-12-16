import dbConnect from '@/lib/db';
import User from '@/lib/models/User';
import { getCurrentUser, unauthorized } from '@/lib/auth-helpers';
import { familyAccountOf } from '@/lib/family';

export const dynamic = 'force-dynamic';

// The signed-in parent's own details, with the FAMILY's students: a second
// parent's login has no students of its own, it shares the family account's.
// `linkedFamily` names that account when this login is a linked parent.
async function profileOf(user) {
  const family = await familyAccountOf(user);
  const linked = String(family._id) !== String(user._id);
  return {
    ...user.toObject(),
    students: family.students || [],
    linkedFamily: linked
      ? {
          name: [family.firstName, family.lastName].filter(Boolean).join(' ') || family.name || '',
          email: family.email,
        }
      : null,
  };
}

// GET /api/family/profile
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  return Response.json({ user: await profileOf(user) });
}

// PUT /api/family/profile
// Name and phone are this parent's own; the students list is the family's, so
// it is saved on the family account whichever parent edits it.
export async function PUT(request) {
  const current = await getCurrentUser();
  if (!current) return unauthorized();

  try {
    const body = await request.json();
    const { firstName, lastName, phone, students } = body || {};
    const update = {};
    if (firstName) update.firstName = firstName.trim();
    if (lastName) update.lastName = lastName.trim();
    if (phone !== undefined) update.phone = phone;

    await dbConnect();
    const user = await User.findByIdAndUpdate(current._id, update, { new: true }).select(
      '-passwordHash',
    );
    if (Array.isArray(students)) {
      const family = await familyAccountOf(user);
      await User.updateOne(
        { _id: family._id },
        { students: students.filter((s) => s.name && s.name.trim()) },
        { runValidators: true },
      );
    }
    return Response.json({ ok: true, user: await profileOf(user) });
  } catch (err) {
    console.error('Profile update error:', err);
    return Response.json({ error: 'Failed to update profile.' }, { status: 500 });
  }
}
