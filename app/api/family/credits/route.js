import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import SessionCredit from '@/lib/models/SessionCredit';
import Tutor from '@/lib/models/Tutor';
import { packsForTutor, findTutorPack, sessionTypesForTutor, quoteFor, ONLINE_METHODS } from '@/lib/pricing';
import { sessionTypeLabel } from '@/lib/sessionTypes';
import { getStripe } from '@/lib/stripe';
import { getCurrentUser, unauthorized } from '@/lib/auth-helpers';
import { familyIdOf } from '@/lib/family';

export const dynamic = 'force-dynamic';

// Credits are per tutor: each one sets their own rates, and a credit bought for
// one tutor books that tutor. lib/booking.js already spends a tutor's own credit
// first and only falls back to a universal one, so nothing here has to teach the
// booking side about it.

// GET /api/family/credits: balances per tutor, the grant history, and what each
// tutor sells.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  await dbConnect();
  const [grants, tutors] = await Promise.all([
    SessionCredit.find({ userId: familyIdOf(user) }).populate('tutorId', 'name specialty').sort({ createdAt: -1 }).lean(),
    Tutor.find({ active: true }).sort({ sortOrder: 1, name: 1 }).lean(),
  ]);

  // One balance per tutor, plus whatever is usable with anyone.
  const now = new Date();
  const isSpendable = (g) =>
    (g.remainingSessions || 0) > 0 && (!g.expiresAt || new Date(g.expiresAt) >= now);

  const byTutor = new Map();
  // The credits that work with anybody are split by kind for the same reason the
  // per-tutor rows are: a semi-private credit cannot book a private slot, so one
  // combined "usable with anybody" figure promises sessions booking will refuse.
  // A null kind is its own row and stays spelled out as "any session type".
  const byAnyTutor = new Map();
  let anyTutorRemaining = 0;
  let expiredSessions = 0;
  for (const g of grants) {
    const remaining = g.remainingSessions || 0;
    if (remaining <= 0) continue;
    // Lapsed sessions are surfaced as their own number, never folded into a
    // balance the booking route would then refuse.
    if (!isSpendable(g)) {
      expiredSessions += remaining;
      continue;
    }
    if (!g.tutorId) {
      anyTutorRemaining += remaining;
      const anyKey = g.sessionType || 'any';
      const anyRow = byAnyTutor.get(anyKey) || {
        sessionType: g.sessionType || null,
        sessionTypeLabel: g.sessionType ? sessionTypeLabel(g.sessionType) : 'Any session type',
        remaining: 0,
      };
      anyRow.remaining += remaining;
      byAnyTutor.set(anyKey, anyRow);
      continue;
    }
    const id = String(g.tutorId._id ?? g.tutorId);
    // Keyed by kind as well, because a private credit cannot book a
    // semi-private slot and a combined figure would promise sessions the family
    // cannot actually use.
    const type = g.sessionType || 'any';
    const key = id + '|' + type;
    const row = byTutor.get(key) || {
      tutorId: id,
      tutorName: g.tutorId.name || 'Instructor',
      sessionType: g.sessionType || null,
      sessionTypeLabel: g.sessionType ? sessionTypeLabel(g.sessionType) : 'Any session type',
      remaining: 0,
    };
    row.remaining += remaining;
    byTutor.set(key, row);
  }

  return Response.json({
    balances: [...byTutor.values()].sort((a, b) => a.tutorName.localeCompare(b.tutorName)),
    anyTutorRemaining,
    // Untyped first: those are the ones that book anything.
    anyTutorBalances: [...byAnyTutor.values()].sort((a, b) =>
      a.sessionType === b.sessionType ? 0 : a.sessionType ? 1 : -1,
    ),
    totalRemaining: [...byTutor.values()].reduce((s, r) => s + r.remaining, 0) + anyTutorRemaining,
    expiredSessions,
    // Only instructors with something to sell: one converted to class-catalog
    // teaching (sellsSessions false) has no pack to offer here.
    tutors: tutors.filter((t) => sessionTypesForTutor(t).length > 0).map((t) => ({
      id: String(t._id),
      name: t.name,
      specialty: t.specialty || '',
      // Falls back to the school-wide list when nobody has priced this tutor yet.
      usesDefaultRates: (t.rates || []).length === 0,
      // Only the kinds this tutor has actually priced. Offering "Private" from
      // someone who has not set a private rate would quote the group price.
      sessionTypes: sessionTypesForTutor(t).map((type) => ({
        type,
        label: sessionTypeLabel(type),
        packs: packsForTutor(t, type),
      })),
      packs: packsForTutor(t),
    })),
    grants: grants.map((g) => ({
      id: String(g._id),
      tutorName: g.tutorId?.name || null,
      totalSessions: g.totalSessions,
      remainingSessions: g.remainingSessions,
      note: g.note,
      grantedBy: g.grantedBy,
      packId: g.packId,
      amountPaidCents: g.amountPaidCents,
      onlineFeeCents: g.onlineFeeCents || 0,
      pending: Boolean(g.pending),
      sessionType: g.sessionType || null,
      sessionTypeLabel: g.sessionType ? sessionTypeLabel(g.sessionType) : 'Any session type',
      expiresAt: g.expiresAt,
      extendedAt: g.extendedAt,
      paid: Boolean(g.stripePaymentIntentId),
      createdAt: g.createdAt,
    })),
  });
}

// Stripe's name for each method we offer. Must match what PayPanel builds its
// Element with, or Stripe rejects the confirm outright.
const METHOD_TYPES = { card: ['card'], ach: ['us_bank_account'] };

// POST /api/family/credits  body { tutorId, packId, method? }
// Starts an online purchase (card or ACH) of one of that tutor's packages. The
// credits are granted by the webhook once the payment actually succeeds, so an
// abandoned checkout grants nothing — and an ACH purchase grants only when the
// transfer clears, days later.
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const tutorId = body?.tutorId?.toString();
  if (!tutorId || !mongoose.isValidObjectId(tutorId)) {
    return Response.json({ error: 'Choose an instructor first.' }, { status: 400 });
  }

  await dbConnect();
  const tutor = await Tutor.findById(tutorId);
  if (!tutor || !tutor.active) {
    return Response.json({ error: 'That instructor is not taking bookings.' }, { status: 404 });
  }

  // Resolved against THIS tutor's list. Looking the id up globally is how a
  // family ends up paying someone else's rate.
  const pack = findTutorPack(tutor, body?.packId);
  if (!pack) return Response.json({ error: 'Unknown package.' }, { status: 400 });

  // The page always sends the method. Requiring it means a checkout tab opened
  // before this deploy fails with a clear message instead of quietly charging
  // 3% more than the stale page displayed.
  const method = String(body?.method || '');
  if (!METHOD_TYPES[method] || !ONLINE_METHODS.includes(method)) {
    return Response.json(
      { error: 'That payment method is not available online. Please contact the school to pay by Zelle or check.' },
      { status: 400 },
    );
  }

  // Recomputed server-side from the tutor's stored rate — never from anything
  // the client sent, so a fee cannot be talked down by the browser.
  const quote = quoteFor(pack.amountCents, method, pack.onlineFeeCents);
  const totalCents = quote.totalCents;
  if (totalCents < 50) {
    return Response.json({ error: 'That package is not purchasable right now.' }, { status: 400 });
  }

  try {
    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.create({
      amount: totalCents,
      currency: 'usd',
      payment_method_types: METHOD_TYPES[method],
      // Instant verification only — see the invoice pay route for why.
      ...(method === 'ach'
        ? { payment_method_options: { us_bank_account: { verification_method: 'instant' } } }
        : {}),
      metadata: {
        source: 'credits',
        // The webhook grants the credits to this account: the family's, so a
        // pack either parent buys is the family's to book.
        userId: String(familyIdOf(user)),
        tutorId: String(tutor._id),
        packId: pack.id,
        sessions: String(pack.sessions),
        method,
        // The adjustment actually charged on top of the pack price (0 for ACH),
        // recorded on the grant by the webhook under this same name.
        onlineFeeCents: String(quote.adjustmentCents),
        amountCents: String(pack.amountCents),
        packName: pack.name,
        // Stamped on the grant by the webhook: this is what the credit may book.
        sessionType: pack.sessionType || 'semi_private',
        // The window is fixed at purchase. Repricing the package later must not
        // move the expiry on sessions a family already owns.
        validMonths: String(pack.validMonths ?? ''),
      },
      description: `Dotori School — ${pack.name} with ${tutor.name}`,
      receipt_email: user.email || undefined,
    });

    return Response.json({
      clientSecret: paymentIntent.client_secret,
      amountCents: totalCents,
      method,
      adjustmentCents: quote.adjustmentCents,
      adjustmentLabel: quote.adjustmentLabel,
      pack: {
        id: pack.id,
        name: pack.name,
        sessions: pack.sessions,
        priceCents: pack.amountCents,
        onlineFeeCents: pack.onlineFeeCents || 0,
        validMonths: pack.validMonths ?? null,
        sessionType: pack.sessionType || 'semi_private',
      },
      tutor: { id: String(tutor._id), name: tutor.name },
    });
  } catch (err) {
    console.error('Credit purchase error:', err);
    const missingKey = /STRIPE_SECRET_KEY/.test(err?.message || '');
    return Response.json(
      {
        error: missingKey
          ? 'Online payments are not switched on yet. Please contact the school.'
          : 'Could not start the payment. Please try again.',
      },
      { status: missingKey ? 503 : 500 },
    );
  }
}
