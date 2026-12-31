import mongoose from 'mongoose';
import { formatInTimeZone } from 'date-fns-tz';
import dbConnect from '@/lib/db';
import Booking from '@/lib/models/Booking';
import SessionCredit from '@/lib/models/SessionCredit';
import RecurringBooking from '@/lib/models/RecurringBooking';
import { SITE_TIMEZONE } from '@/lib/slots';
import { unauthorized } from '@/lib/auth-helpers';
import { getMyTutor, notTutor } from '@/lib/tutor-helpers';

export const dynamic = 'force-dynamic';

// PATCH /api/tutor/bookings/:id  body { action: 'no_show' | 'undo_no_show' }
// The instructor records that a student did not come to a session that has
// started, or takes that back. Nothing else changes: the seat was held and the
// credit stays used, as for a session that was attended, and nobody is emailed.
// An admin may mark any instructor's session.
export async function PATCH(request, { params }) {
  const { user, tutor } = await getMyTutor();
  if (!user) return unauthorized();
  const isAdmin = user.role === 'admin';
  if (!tutor && !isAdmin) return notTutor();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const action = body?.action;
  if (action !== 'no_show' && action !== 'undo_no_show') {
    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  }

  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return Response.json({ error: 'Booking not found.' }, { status: 404 });
    }
    await dbConnect();

    const booking = await Booking.findOne(isAdmin ? { _id: id } : { _id: id, tutorId: tutor._id });
    if (!booking) return Response.json({ error: 'Booking not found.' }, { status: 404 });

    if (action === 'undo_no_show') {
      if (booking.status !== 'no_show') {
        return Response.json({ error: 'This session is not marked as a no-show.' }, { status: 409 });
      }
      booking.status = 'scheduled';
      booking.noShowBy = '';
      booking.noShowAt = null;
      await booking.save();
      return Response.json({ ok: true, status: 'scheduled', message: 'No-show removed.' });
    }

    if (booking.status !== 'scheduled') {
      const why =
        booking.status === 'no_show'
          ? 'This session is already marked as a no-show.'
          : booking.status === 'completed'
            ? 'This session was logged as attended. Remove it instead if that was a mistake.'
            : 'This session was cancelled.';
      return Response.json({ error: why }, { status: 409 });
    }
    if (booking.startAt.getTime() > Date.now()) {
      return Response.json(
        { error: 'This session has not started yet. Cancel it instead if the student is not coming.' },
        { status: 400 },
      );
    }

    booking.status = 'no_show';
    booking.noShowBy =
      [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || user.email || '';
    booking.noShowAt = new Date();
    await booking.save();

    const usedCredit = Boolean(booking.creditIds?.length || booking.creditId);
    return Response.json({
      ok: true,
      status: 'no_show',
      message: usedCredit
        ? 'Marked as a no-show. The session still counts as used.'
        : 'Marked as a no-show.',
    });
  } catch (err) {
    console.error('Tutor no-show error:', err);
    return Response.json({ error: 'Failed to update the booking.' }, { status: 500 });
  }
}

// DELETE /api/tutor/bookings/:id: the tutor cancels a session on their own
// schedule, or undoes one they logged after the fact ('completed'). Because the
// tutor (not the family) is cancelling, any consumed session credit is always
// refunded. If the session belonged to a standing weekly booking, the date is
// recorded so the cron won't re-book it.
export async function DELETE(request, { params }) {
  const { user, tutor } = await getMyTutor();
  if (!user) return unauthorized();
  if (!tutor) return notTutor();

  try {
    const { id } = await params;
    await dbConnect();

    const booking = await Booking.findOne({ _id: id, tutorId: tutor._id });
    if (!booking) return Response.json({ error: 'Booking not found.' }, { status: 404 });
    if (booking.status === 'cancelled') {
      return Response.json({ error: 'This booking is already cancelled.' }, { status: 400 });
    }
    const wasLogged = booking.status === 'completed';

    booking.status = 'cancelled';
    await booking.save();

    // Refund every credit the booking consumed (2 for a private session).
    const creditIds = booking.creditIds?.length ? booking.creditIds : booking.creditId ? [booking.creditId] : [];
    let refunded = false;
    if (creditIds.length) {
      await Promise.all(creditIds.map((id) => SessionCredit.findByIdAndUpdate(id, { $inc: { remainingSessions: 1 } })));
      refunded = true;
    }

    if (booking.recurringId) {
      const dateKey = formatInTimeZone(booking.startAt, SITE_TIMEZONE, 'yyyy-MM-dd');
      await RecurringBooking.findByIdAndUpdate(booking.recurringId, {
        $addToSet: { skipDates: dateKey },
      });
    }

    const what = wasLogged ? 'Logged session removed' : 'Session cancelled';
    return Response.json({
      ok: true,
      refunded,
      message: refunded ? `${what} and the family's session credit was refunded.` : `${what}.`,
    });
  } catch (err) {
    console.error('Tutor cancel error:', err);
    return Response.json({ error: 'Failed to cancel the booking.' }, { status: 500 });
  }
}
