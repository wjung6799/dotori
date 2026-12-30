import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Class from '@/lib/models/Class';
import EnrollmentRequest, { LIVE_REQUEST_STATUSES } from '@/lib/models/EnrollmentRequest';
import Enrollment from '@/lib/models/Enrollment';
import RegistrationWindow from '@/lib/models/RegistrationWindow';
import { getCurrentUser, unauthorized } from '@/lib/auth-helpers';
import { familyIdOf, familyAccountOf } from '@/lib/family';
import { registrationRefusal } from '@/lib/registration';
import { sendEnrollmentRequestAlert } from '@/lib/mailer';

export const dynamic = 'force-dynamic';

// A family asking for a seat in a class, group or private. It joins the same
// queue instructors propose into, because the office still decides the level:
// approval is what creates the Enrollment and its Invoice. Nothing here charges
// anyone.
//
// Asking for a group class that is already full does not fail: the request goes
// on that class's waitlist instead, and the office approves it from there when
// a seat opens.
//
// Sessions paid with credits are a different operation (packs the family buys
// and books itself at /dashboard/booking) and never come through here.

// More than this many open asks from one family is someone clicking through the
// catalog, not a real placement question.
const MAX_PENDING = 10;

const SCHOOL_EMAIL = process.env.CONTACT_EMAIL || 'info@dotorischool.org';

// GET /api/family/enrollment-requests: this family's own requests, whoever raised them.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  await dbConnect();
  void Class;
  const requests = await EnrollmentRequest.find({ userId: familyIdOf(user) })
    .populate('classId', 'name schedule quarter')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return Response.json({
    requests: requests.map((r) => {
      const source = r.source || 'tutor';
      return {
        id: String(r._id),
        studentName: r.studentName,
        classId: String(r.classId?._id || r.classId || ''),
        className: r.classId?.name || 'Class',
        schedule: r.classId?.schedule || '',
        quarter: r.classId?.quarter || '',
        // An instructor's note is written to the office, and the office's
        // decline reason on it is written back to the instructor. Neither was
        // meant for the family, so both only show on the family's own asks.
        note: source === 'family' ? r.note : '',
        status: r.status,
        declineReason: source === 'family' ? r.declineReason : '',
        waitlistNote: source === 'family' ? r.waitlistNote || '' : '',
        source,
        createdAt: r.createdAt,
        decidedAt: r.decidedAt,
      };
    }),
  });
}

// POST /api/family/enrollment-requests  body { classId, studentName, note? }
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const classId = body?.classId?.toString();
  const studentName = (body?.studentName || '').toString().trim();
  const note = (body?.note || '').toString().trim().slice(0, 500);
  if (!classId || !mongoose.isValidObjectId(classId)) {
    return Response.json({ error: 'Class not found.' }, { status: 404 });
  }
  if (!studentName) {
    return Response.json({ error: 'Pick which student the seat is for.' }, { status: 400 });
  }

  await dbConnect();
  // The ask is filed on the family, whichever parent's login made it.
  const family = await familyAccountOf(user);
  const familyId = family._id;

  // Only a child already on the family's profile. A free-typed name would put a
  // student the office has never heard of on an invoice.
  const student = (family.students || []).find((s) => (s.name || '').trim() === studentName);
  if (!student) {
    return Response.json(
      { error: 'Add this student under My students first, then request the seat.' },
      { status: 400 },
    );
  }

  const cls = await Class.findById(classId);
  if (!cls || !cls.active) return Response.json({ error: 'Class not found.' }, { status: 404 });

  // A family may only ask while the office has the class's term open. A term
  // with no period set is closed. This gates the family's own ask only: the
  // office still places students and approves requests at any time.
  const win = await RegistrationWindow.findOne({ quarter: cls.quarter }).lean();
  const refusal = registrationRefusal(cls.quarter, win);
  if (refusal) return Response.json({ error: refusal }, { status: 403 });

  const already = await Enrollment.findOne({
    userId: familyId,
    classId,
    studentName,
    paymentStatus: { $ne: 'refunded' },
  });
  if (already) {
    return Response.json({ error: `${studentName} is already in ${cls.name}.` }, { status: 409 });
  }

  const live = await EnrollmentRequest.findOne({
    userId: familyId,
    classId,
    studentName,
    status: { $in: LIVE_REQUEST_STATUSES },
  });
  if (live) {
    return Response.json(
      {
        error:
          live.status === 'waitlist'
            ? `${studentName} is already on the waitlist for ${cls.name}. The school will email you if a seat opens.`
            : `You already asked for a seat for ${studentName} in ${cls.name}. The school will get back to you.`,
      },
      { status: 409 },
    );
  }

  // Seats are checked again at approval. A class that is visibly full takes the
  // ask onto its waitlist; the office's manual count wins when set, as it does
  // on the catalog. Private and semi-private classes are slots the school
  // assigns one family at a time, so a full one has no waitlist to join.
  const seated = await Enrollment.countDocuments({ classId, paymentStatus: { $in: ['pending', 'paid'] } });
  const full = (cls.manualEnrolled ?? seated) >= (cls.capacity ?? 0);
  if (full && cls.category === '1on1') {
    return Response.json(
      { error: `${cls.name} is full. Contact the school to ask about another time.` },
      { status: 409 },
    );
  }

  const openCount = await EnrollmentRequest.countDocuments({
    userId: familyId,
    status: { $in: LIVE_REQUEST_STATUSES },
  });
  if (openCount >= MAX_PENDING) {
    return Response.json(
      { error: 'You have several requests waiting already. Please wait for the school to answer those first.' },
      { status: 429 },
    );
  }

  const created = await EnrollmentRequest.create({
    source: 'family',
    tutorId: null,
    tutorName: '',
    userId: familyId,
    studentName,
    classId,
    note,
    ...(full ? { status: 'waitlist', waitlistedAt: new Date() } : {}),
  });

  // Best-effort: the request is already in the queue (and counted on the admin
  // sidebar), so a mail outage must not tell the family it failed.
  try {
    await sendEnrollmentRequestAlert({
      to: SCHOOL_EMAIL,
      parentName:
        [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || user.email,
      email: user.email,
      studentName,
      className: cls.name,
      schedule: cls.schedule,
      note,
      waitlist: full,
      siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
    });
  } catch (err) {
    console.error('Enrollment request alert failed:', String(created._id), err?.message || err);
  }

  return Response.json({ ok: true, id: String(created._id), status: created.status }, { status: 201 });
}

// DELETE /api/family/enrollment-requests?id=  the family withdraws its own ask,
// or leaves a waitlist. Only while it is still pending or waiting: once decided
// it is part of the record. An instructor's proposal is the instructor's to
// withdraw, not the family's.
export async function DELETE(request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id || !mongoose.isValidObjectId(id)) {
    return Response.json({ error: 'Request not found.' }, { status: 404 });
  }

  await dbConnect();
  const removed = await EnrollmentRequest.findOneAndDelete({
    _id: id,
    userId: familyIdOf(user),
    source: 'family',
    status: { $in: LIVE_REQUEST_STATUSES },
  });
  if (!removed) return Response.json({ error: 'Request not found.' }, { status: 404 });

  return Response.json({ ok: true });
}
