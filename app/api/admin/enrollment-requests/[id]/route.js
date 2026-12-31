import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import EnrollmentRequest, { LIVE_REQUEST_STATUSES } from '@/lib/models/EnrollmentRequest';
import Enrollment from '@/lib/models/Enrollment';
import Class from '@/lib/models/Class';
import { billSeat } from '@/lib/invoicing';
import { termLabel } from '@/lib/registration';
import { sendSeatConfirmed, sendSeatRequestAnswered } from '@/lib/mailer';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';
import { familyRecipients } from '@/lib/family';

export const dynamic = 'force-dynamic';

// PATCH /api/admin/enrollment-requests/:id
//   body { action: 'approve'|'decline'|'waitlist', reason?, markPaid?, notify? }
// Approving makes the seat real: it creates the Enrollment, puts the tuition on
// the family's DRAFT invoice for the quarter, and closes the request. The family
// is not billed here. The office edits the drafts and sends them from the
// invoices page. Declining records why. 'waitlist' parks a request that has no
// seat to go to; it stays open and can be approved or declined later.
//
// notify emails the family the answer: the seat is confirmed (no amount), the
// request is on the waitlist, or it was declined, with the office's words. A
// family that asked for the seat is waiting for an answer, so it defaults on for
// them; an instructor's proposal may be news to the family, so there it
// defaults off.
export async function PATCH(request, { params }) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return Response.json({ error: 'Request not found.' }, { status: 404 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  await dbConnect();
  const req = await EnrollmentRequest.findById(id);
  if (!req) return Response.json({ error: 'Request not found.' }, { status: 404 });
  if (!LIVE_REQUEST_STATUSES.includes(req.status)) {
    return Response.json({ error: `This request was already ${req.status}.` }, { status: 409 });
  }

  const adminName =
    [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.name || admin.email;
  const fromFamily = (req.source || 'tutor') === 'family';
  const notify = typeof body?.notify === 'boolean' ? body.notify : fromFamily;
  const reason = (body?.reason || '').toString().trim().slice(0, 500);

  if (body?.action === 'decline' || body?.action === 'waitlist') {
    const answer = body.action === 'decline' ? 'declined' : 'waitlist';
    if (answer === 'waitlist' && req.status === 'waitlist') {
      return Response.json({ error: 'This request is already on the waitlist.' }, { status: 409 });
    }
    // The class may be gone by now; the answer still stands without its name.
    const cls = await Class.findById(req.classId).select('name').lean();

    if (answer === 'declined') {
      req.status = 'declined';
      req.declineReason = reason;
      req.decidedBy = adminName;
      req.decidedAt = new Date();
    } else {
      req.status = 'waitlist';
      req.waitlistNote = reason;
      req.waitlistedAt = new Date();
    }
    await req.save();

    // Best-effort, like the approval mail below: the answer is already saved.
    let emailed = false;
    if (notify) {
      try {
        const family = await familyRecipients(req.userId);
        if (family.emails.length) {
          await sendSeatRequestAnswered({
            to: family.emails,
            parentName: family.greeting,
            studentName: req.studentName,
            className: cls?.name || 'the class',
            answer,
            message: reason,
            siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
          });
          emailed = true;
        }
      } catch (err) {
        console.error(`Seat request ${answer} email failed`, id, err?.message || err);
      }
    }
    return Response.json({ ok: true, status: answer, notify, emailed });
  }

  if (body?.action !== 'approve') {
    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  }

  const cls = await Class.findById(req.classId);
  if (!cls) return Response.json({ error: 'That class no longer exists.' }, { status: 404 });

  // Re-check both duplicates and capacity: the request may have sat in the queue
  // while the class filled up or the student was placed by hand.
  const already = await Enrollment.findOne({
    userId: req.userId,
    classId: req.classId,
    studentName: req.studentName,
    paymentStatus: { $ne: 'refunded' },
  });
  if (already) {
    return Response.json(
      { error: 'That student is already enrolled — decline this request instead.' },
      { status: 409 },
    );
  }

  const seated = await Enrollment.countDocuments({
    classId: req.classId,
    paymentStatus: { $in: ['pending', 'paid'] },
  });
  if (seated >= (cls.capacity ?? 0)) {
    return Response.json({ error: `${cls.name} is now full (${seated}/${cls.capacity}).` }, { status: 409 });
  }

  // markPaid means the money already arrived offline, so no bill is raised.
  const markPaid = body?.markPaid === true;

  const enrollment = await Enrollment.create({
    userId: req.userId,
    classId: req.classId,
    studentName: req.studentName,
    quarter: cls.quarter,
    paymentStatus: markPaid ? 'paid' : 'pending',
    amountPaid: Number(cls.price) || 0,
    notes: fromFamily
      ? 'Approved from family request'
      : `Approved from ${req.tutorName || 'instructor'} request`,
    ...(markPaid ? { paidAt: new Date() } : {}),
  });

  let invoice = null;
  let merged = false;
  let billError = false;
  if (!markPaid) {
    try {
      ({ invoice, merged } = await billSeat({
        userId: req.userId,
        enrollment,
        cls,
        issuedBy: adminName,
        notes: req.note,
      }));
    } catch (err) {
      billError = true;
      console.error('Invoice creation failed approving request', id, err);
    }
  }

  req.status = 'approved';
  req.decidedBy = adminName;
  req.decidedAt = new Date();
  req.enrollmentId = enrollment._id;
  if (invoice) req.invoiceId = invoice._id;
  await req.save();

  // Best-effort: the seat is already real, so a mail outage must not fail the
  // approval. The office is told when the email did not go.
  let emailed = false;
  if (notify) {
    try {
      const family = await familyRecipients(req.userId);
      if (family.emails.length) {
        await sendSeatConfirmed({
          to: family.emails,
          parentName: family.greeting,
          studentName: req.studentName,
          className: cls.name,
          schedule: cls.schedule,
          quarter: termLabel(cls.quarter),
          invoiceToFollow: Boolean(invoice),
          siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
        });
        emailed = true;
      }
    } catch (err) {
      console.error('Seat confirmation email failed approving request', id, err?.message || err);
    }
  }

  return Response.json({
    ok: true,
    status: 'approved',
    invoice: invoice ? { number: invoice.number, subtotalCents: invoice.subtotalCents, merged } : null,
    notify,
    emailed,
    invoiceNote: markPaid
      ? 'Marked paid, so there is no invoice.'
      : invoice
        ? null
        : billError
          ? 'The invoice could not be created. Add it by hand.'
          : 'No invoice: this class has no price set.',
  });
}
