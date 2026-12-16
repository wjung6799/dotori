import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import User from '@/lib/models/User';
import Enrollment from '@/lib/models/Enrollment';
import EnrollmentRequest from '@/lib/models/EnrollmentRequest';
import EnrollmentSurvey from '@/lib/models/EnrollmentSurvey';
import Invoice from '@/lib/models/Invoice';
import SessionCredit from '@/lib/models/SessionCredit';
import Booking from '@/lib/models/Booking';
import RecurringBooking from '@/lib/models/RecurringBooking';
import Report from '@/lib/models/Report';
import Feedback from '@/lib/models/Feedback';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

// A second parent who made their own login (mom signed up with Google, dad with
// an email and password) is linked to the family's account here. From then on
// that login sees the family's students, classes, bills, credits, bookings,
// reports and feedback, can pay and reply, and every school email to the family
// goes to both. See lib/family.js.

// Records a login can own. A login that already has any of these is a family
// in its own right; linking it would hide them, so the office is asked to sort
// that out first.
const OWNED = [
  ['class seat', Enrollment],
  ['invoice', Invoice],
  ['session credit', SessionCredit],
  ['booking', Booking],
  ['weekly booking', RecurringBooking],
  ['class request', EnrollmentRequest],
  ['enrollment form', EnrollmentSurvey],
  ['report', Report],
  ['feedback note', Feedback],
];

async function ownedRecords(userId) {
  const counts = await Promise.all(OWNED.map(([, Model]) => Model.countDocuments({ userId })));
  return OWNED.map(([label], i) => [label, counts[i]]).filter(([, n]) => n > 0);
}

// POST /api/admin/families/link  body { familyId, email }
// Link the login with this email to the family account familyId.
export async function POST(request) {
  if (!(await getAdminUser())) return forbidden();

  const body = await request.json().catch(() => null);
  const familyId = body?.familyId?.toString();
  const email = (body?.email || '').toString().trim().toLowerCase();
  if (!familyId || !mongoose.isValidObjectId(familyId)) {
    return Response.json({ error: 'Family not found.' }, { status: 404 });
  }
  if (!email) return Response.json({ error: "Enter the other parent's sign-in email." }, { status: 400 });

  await dbConnect();
  const family = await User.findById(familyId).select('role familyId email');
  if (!family || family.role !== 'family' || family.familyId) {
    return Response.json({ error: 'Family not found.' }, { status: 404 });
  }

  const login = await User.findOne({ email }).select('role familyId email firstName lastName name');
  if (!login) {
    return Response.json(
      { error: `No account signs in as ${email}. The other parent has to create their login first.` },
      { status: 404 },
    );
  }
  if (String(login._id) === String(family._id)) {
    return Response.json({ error: 'That is the family account itself.' }, { status: 400 });
  }
  if (login.role !== 'family') {
    return Response.json({ error: 'Only a family login can be linked to a family.' }, { status: 400 });
  }
  if (login.familyId) {
    return Response.json(
      {
        error:
          String(login.familyId) === String(family._id)
            ? 'That login is already linked to this family.'
            : 'That login is already linked to another family. Unlink it there first.',
      },
      { status: 409 },
    );
  }
  if (await User.exists({ familyId: login._id })) {
    return Response.json(
      { error: 'Other logins are linked to that account. It is a family of its own and cannot be linked.' },
      { status: 409 },
    );
  }
  const owned = await ownedRecords(login._id);
  if (owned.length) {
    const list = owned.map(([label, n]) => `${n} ${label}${n === 1 ? '' : 's'}`).join(', ');
    return Response.json(
      {
        error: `That login has its own records (${list}). Linking it would hide them, so it was not linked. Those records have to be moved to the family first.`,
      },
      { status: 409 },
    );
  }

  login.familyId = family._id;
  await login.save();
  return Response.json({ ok: true });
}

// DELETE /api/admin/families/link?userId=  Unlink a parent's login. It goes back
// to being an empty account of its own; the family's records stay where they are.
export async function DELETE(request) {
  if (!(await getAdminUser())) return forbidden();
  const userId = new URL(request.url).searchParams.get('userId');
  if (!userId || !mongoose.isValidObjectId(userId)) {
    return Response.json({ error: 'Login not found.' }, { status: 404 });
  }
  await dbConnect();
  const res = await User.updateOne({ _id: userId, familyId: { $ne: null } }, { $set: { familyId: null } });
  if (!res.matchedCount) return Response.json({ error: 'That login is not linked to a family.' }, { status: 404 });
  return Response.json({ ok: true });
}
