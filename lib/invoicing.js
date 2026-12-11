import mongoose from 'mongoose';
import Counter from '@/lib/models/Counter';
import Invoice from '@/lib/models/Invoice';
import Enrollment from '@/lib/models/Enrollment';
import SessionCredit from '@/lib/models/SessionCredit';
import User from '@/lib/models/User';
import '@/lib/models/Class'; // registers the model for populate()
import { quoteFor, convenienceFeeFor } from '@/lib/pricing';
import { sendInvoiceCancelled, sendInvoiceIssued } from '@/lib/mailer';

// Invoice numbers are DOT-<year>-<4 digits>, minted from an atomic counter so
// two seats assigned in the same second cannot collide. Counting existing
// invoices would race.
export async function nextInvoiceNumber(now = new Date()) {
  const year = now.getFullYear();
  const doc = await Counter.findByIdAndUpdate(
    `invoice-${year}`,
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  return `DOT-${year}-${String(doc.seq).padStart(4, '0')}`;
}

// Create an invoice, re-minting its number if the counter has drifted out of
// step with what is already stored (a restored dump, a hand-inserted row). The
// counter is normally authoritative, but a hard 500 on a duplicate number would
// block a family from ever being billed, so collisions are absorbed here.
async function createNumbered(fields, attempts = 5) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await Invoice.create({ ...fields, number: await nextInvoiceNumber() });
    } catch (err) {
      const isDuplicateNumber = err?.code === 11000 && err?.keyPattern?.number;
      if (!isDuplicateNumber || i === attempts - 1) throw err;
      // Loop: nextInvoiceNumber has already advanced the counter past the clash.
    }
  }
  throw new Error('Could not allocate an invoice number.');
}

// Net days a family gets to pay. Short enough to chase, long enough to be fair.
const DUE_DAYS = 14;
const dueFrom = (from, days = DUE_DAYS) => new Date(from.getTime() + days * 24 * 60 * 60 * 1000);

// Raise a bill and tell the family about it. Everything that invoices a family —
// a class seat, a make-up session, materials, a deposit — comes through here, so
// numbering, the fee snapshot and the notification cannot drift apart.
//
// Returns null for a zero total: a $0 invoice is noise, and Stripe would reject
// the charge anyway.
export async function createInvoice({
  userId,
  studentName = '',
  items,
  onlineFeeCents = null,
  dueInDays = DUE_DAYS,
  summary = '',
  enrollmentId = null,
  classId = null,
  quarter = '',
  creditId = null,
  enrollmentIds = [],
  issuedBy = '',
  notes = '',
  // A draft waits for the office: not shown to the family, not payable, no due
  // date until it is sent (issueDraft below).
  draft = false,
  // Office-created invoices no longer email on creation — the family gets one
  // accurate email when the office presses Send (so siblings merged onto one
  // bill are announced once, not per seat). Pass notify:true to email now.
  notify = false,
}) {
  const lines = (items || [])
    .map((it) => ({
      description: String(it.description || '').trim(),
      detail: String(it.detail || '').trim(),
      amountCents: Math.round(Number(it.amountCents) || 0),
      studentName: it.studentName || '',
      enrollmentId: it.enrollmentId || null,
      kind: it.kind || 'other',
    }))
    // Discounts are the one line allowed below zero — everything else at zero
    // or less is a typo, not a price.
    .filter((it) => it.description && (it.amountCents > 0 || (it.kind === 'discount' && it.amountCents < 0)));

  const subtotalCents = lines.reduce((sum, it) => sum + it.amountCents, 0);
  if (subtotalCents <= 0) return null;

  const invoice = await createNumbered({
    userId,
    studentName,
    items: lines,
    subtotalCents,
    // Snapshot the fee so this bill keeps asking for the same amount however the
    // catalog is repriced later.
    onlineFeeCents: convenienceFeeFor(subtotalCents, onlineFeeCents),
    status: draft ? 'draft' : 'open',
    dueAt: draft ? null : dueFrom(new Date(), dueInDays),
    enrollmentId,
    enrollmentIds,
    classId,
    quarter,
    creditId,
    issuedBy,
    notes,
  });

  // Best-effort: a mail outage must not undo a bill the office just raised, and
  // the invoice is visible in the portal either way.
  if (notify) {
    try {
      await sendInvoiceEmail(invoice, summary || lines[0].description);
    } catch (err) {
      console.error('Invoice email failed for', invoice.number, err?.message || err);
    }
  }

  return invoice;
}

// ── Quarterly discounts ────────────────────────────────────────────
// The handbook's two standing discounts, applied automatically when a bill is
// raised. Both are $100, both at most ONCE per family per quarter, and 1:1 /
// semi-private session assignments count as classes (owner's rule):
//   multi-class — the same student's second class of the quarter
//   sibling     — a second sibling joins the quarter
// "Already granted" is read off existing non-void invoices, so re-raising a
// bill can never stack a discount twice.
const DISCOUNT_CENTS = 10000;
const MULTI_CLASS_LABEL = 'Multi-class discount';
const SIBLING_LABEL = 'Sibling discount';
// The lines this file writes itself, as opposed to a discount the office typed.
const isAutoDiscount = (it) =>
  it.kind === 'discount' && (it.description.startsWith(MULTI_CLASS_LABEL) || it.description === SIBLING_LABEL);

// The two standing quarterly discounts, computed from the family's REAL state
// this quarter: $100 multi-class (any one student in 2+ classes) and $100
// sibling (2+ distinct students). Each is granted at most once per family per
// quarter — "given" is read off the family's other non-void invoices, so it
// never stacks across separate bills, and `excludeInvoiceId` lets an invoice
// being recomputed ignore its own current discount lines. A discount that would
// drag the bill below Stripe's floor is skipped (it stays available for the
// next bill). Assigned session packs count as classes (owner's rule).
//
// Counts come from what is actually in the database — enrollments already
// created, packs already assigned — so callers must create the enrollment
// BEFORE asking (the single, bundle and merge paths all do).
export async function quarterlyDiscountLines({ userId, quarter, baseCents = Infinity, excludeInvoiceId = null }) {
  if (!quarter) return [];

  const [enrollments, assignments, discounted] = await Promise.all([
    Enrollment.find({ userId, quarter, paymentStatus: { $ne: 'refunded' } }).select('studentName').lean(),
    Invoice.find({ userId, quarter, creditId: { $ne: null }, status: { $ne: 'void' } }).select('studentName').lean(),
    Invoice.find({
      userId,
      quarter,
      status: { $ne: 'void' },
      'items.kind': 'discount',
      ...(excludeInvoiceId ? { _id: { $ne: excludeInvoiceId } } : {}),
    }).select('items').lean(),
  ]);

  const given = new Set(
    discounted.flatMap((inv) => inv.items.filter((it) => it.kind === 'discount').map((it) => it.description)),
  );
  // A bill from before multi-class became per-student wrote the bare label
  // 'Multi-class discount' with no name. Treat its presence as "one multi
  // already given" so the deploy boundary cannot double-grant $100.
  const legacyMulti = given.has(MULTI_CLASS_LABEL);
  let legacyMultiSpent = false;

  // Per-student class counts across everything the family holds this quarter.
  const counts = new Map();
  for (const d of [...enrollments, ...assignments]) {
    if (d.studentName) counts.set(d.studentName, (counts.get(d.studentName) || 0) + 1);
  }

  const lines = [];
  let room = baseCents - STRIPE_MIN_CENTS;
  const offer = (description, detail) => {
    if (room < DISCOUNT_CENTS) return;
    lines.push({ description, detail, amountCents: -DISCOUNT_CENTS, kind: 'discount' });
    room -= DISCOUNT_CENTS;
  };

  // Multi-class is PER STUDENT: each student who takes two or more classes this
  // quarter earns their own $100 (owner's rule — "멀티는 학생 한명당"). The
  // student's name is on the line so a second class for a DIFFERENT sibling
  // grants its own, and a re-raise never doubles one already given.
  for (const [student, count] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (count < 2) continue;
    const description = `${MULTI_CLASS_LABEL} · ${student}`;
    if (given.has(description)) continue;
    // The one bare legacy multi covers the first eligible student, so it is not
    // granted twice across the format change.
    if (legacyMulti && !legacyMultiSpent) { legacyMultiSpent = true; continue; }
    offer(description, `${student} takes ${count} classes this quarter`);
  }
  // Sibling is PER FAMILY: one $100 whether two children enrol or more
  // ("시블링은 두명이고 세명이고 같음").
  if (!given.has(SIBLING_LABEL) && counts.size >= 2) {
    offer(SIBLING_LABEL, 'Two or more siblings enrolled this quarter');
  }
  return lines;
}

// The lines one class seat puts on a bill. Materials are their own line when the
// class charges for them, because that is how the tuition sheet quotes them.
// Folded into the tuition figure, a family comparing the bill to the sheet finds
// a number that matches neither. `priceOption` is one of the class's named
// pricing options ({label, price}), picked by the office at assignment time.
export function seatLines({ cls, enrollmentId = null, studentName, dayChoice = '', priceOption = null }) {
  const tuitionCents = Math.round(Number(priceOption?.price ?? cls?.price ?? 0) * 100);
  const materialsCents = Math.round(Number(cls?.materialsFee || 0) * 100);
  return [
    {
      description: `${cls.name} — tuition · ${studentName}`,
      detail: [cls.schedule, dayChoice, priceOption ? priceOption.label : ''].filter(Boolean).join(' · '),
      amountCents: tuitionCents,
      studentName,
      enrollmentId,
      kind: 'tuition',
    },
    ...(materialsCents > 0
      ? [
          {
            description: `${cls.name} — books & materials · ${studentName}`,
            detail: '',
            amountCents: materialsCents,
            studentName,
            enrollmentId,
            kind: 'other',
          },
        ]
      : []),
  ];
}

const sumCents = (lines) => lines.reduce((sum, it) => sum + it.amountCents, 0);

// `lines` (no discounts) plus the discounts this bill should carry now. The
// standing ones are recomputed; anything the office typed itself is kept, and
// once the office has edited the discounts they are all left as they are. The
// exception is a discount bigger than what is left after a seat is dropped.
async function withDiscounts(invoice, lines) {
  const fits = (discounts) => sumCents(lines) + sumCents(discounts) >= STRIPE_MIN_CENTS;
  const current = invoice.items.filter((it) => it.kind === 'discount');
  if (invoice.discountsEdited && fits(current)) return [...lines, ...current];
  const own = current.filter((it) => !isAutoDiscount(it));
  const typed = fits(own) ? own : [];
  const standing = await quarterlyDiscountLines({
    userId: invoice.userId,
    quarter: invoice.quarter,
    baseCents: sumCents(lines) + sumCents(typed),
    excludeInvoiceId: invoice._id,
  });
  return [...lines, ...typed, ...standing];
}

// The family's unsent class bill this quarter: the one a new seat should JOIN,
// so a family's classes land on a single invoice however the office enrolls
// them (one at a time or all at once). A bill already sent is never grown; the
// seat starts a new draft instead.
export async function findDraftInvoice({ userId, quarter }) {
  return Invoice.findOne({ userId, quarter, status: 'draft', creditId: null }).sort({ issuedAt: 1 });
}

// Add one more seat to a draft and recompute the quarterly discounts across
// everything now on it. Create the enrollment FIRST: the discounts count what is
// in the database. Returns the updated invoice, or null when the draft was sent
// or cancelled in the meantime (the caller then starts a new one).
export async function addSeatToInvoice({ invoice, cls, studentName, priceOption = null, enrollmentId, dayChoice = '' }) {
  const enrollmentIds = invoice.enrollmentIds?.length
    ? [...invoice.enrollmentIds, enrollmentId]
    : [invoice.enrollmentId, enrollmentId].filter(Boolean);
  const items = await withDiscounts(invoice, [
    ...invoice.items.filter((it) => it.kind !== 'discount'),
    ...seatLines({ cls, enrollmentId, studentName, dayChoice, priceOption }),
  ]);
  const subtotalCents = sumCents(items);
  // The names on the bill come from the ENROLLMENTS, never parsed back out of a
  // description — a legacy line without a ' · student' suffix would otherwise
  // corrupt the header.
  const enrs = await Enrollment.find({ _id: { $in: enrollmentIds } }).select('studentName').lean();
  const names = [...new Set(enrs.map((e) => e.studentName).filter(Boolean))];
  return Invoice.findOneAndUpdate(
    { _id: invoice._id, status: 'draft' },
    {
      $set: {
        enrollmentIds,
        items,
        subtotalCents,
        // Fee snapshot tracks the merged basket (a no-op under the percentage modes).
        onlineFeeCents: convenienceFeeFor(subtotalCents, null),
        ...(names.length ? { studentName: names.join(', ') } : {}),
      },
    },
    { new: true },
  );
}

// Put one new seat on the family's bill for the quarter: their draft if they
// have one, else a new draft. Returns { invoice, merged }; invoice is null for a
// class with no price.
export async function billSeat({ userId, enrollment, cls, priceOption = null, issuedBy = '', notes = '' }) {
  if (Number(priceOption?.price ?? cls?.price ?? 0) <= 0) return { invoice: null, merged: false };
  const draft = await findDraftInvoice({ userId, quarter: cls.quarter || '' });
  if (draft) {
    const grown = await addSeatToInvoice({
      invoice: draft,
      cls,
      studentName: enrollment.studentName,
      priceOption,
      enrollmentId: enrollment._id,
      dayChoice: enrollment.dayChoice,
    });
    if (grown) return { invoice: grown, merged: true };
  }
  const invoice = await createClassInvoice({ user: { _id: userId }, enrollment, cls, priceOption, issuedBy, notes });
  return { invoice, merged: false };
}

// The seats with no bill the family can act on: theirs is still a draft, or was
// cancelled. The family's pages show these as confirmed, with no amount and
// nothing to pay. A seat that never had an invoice is not in the set.
export async function unbilledSeatIds(userId) {
  const invoices = await Invoice.find({ userId }).select('status enrollmentId enrollmentIds').lean();
  const seatsOn = (list) =>
    new Set(list.flatMap((i) => [i.enrollmentId, ...(i.enrollmentIds || [])]).filter(Boolean).map(String));
  const isLive = (i) => i.status !== 'draft' && i.status !== 'void';
  const live = seatsOn(invoices.filter(isLive));
  return new Set([...seatsOn(invoices.filter((i) => !isLive(i)))].filter((id) => !live.has(id)));
}

// Save the office's edit of a draft. `rows` are what the editor shows, in order:
// { from, description, detail, amountCents, discount }. `from` is the index of
// the line it started as (it keeps that line's seat), or null for a new line.
// Returns { error, status } or { invoice }.
export async function editDraft({ id, rows, seenSubtotalCents }) {
  const invoice = await Invoice.findById(id);
  if (!invoice) return { error: 'Invoice not found.', status: 404 };
  if (invoice.status !== 'draft') return { error: 'Only an invoice that has not been sent can be edited.', status: 409 };
  const before = invoice.items;
  // A seat added while the editor was open would be wiped out by saving over it.
  if (seenSubtotalCents !== invoice.subtotalCents) {
    return { error: 'This invoice changed while you were editing it. Reload and try again.', status: 409 };
  }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 40) {
    return { error: 'An invoice needs at least one line. To cancel it, void it instead.', status: 400 };
  }

  const items = [];
  for (const row of rows) {
    const was = Number.isInteger(row?.from) ? before[row.from] : null;
    const discount = was ? was.kind === 'discount' : row?.discount === true;
    const description = String(row?.description || '').trim().slice(0, 200);
    const amount = Math.round(Number(row?.amountCents));
    if (!description) return { error: 'Every line needs a description.', status: 400 };
    if (!Number.isFinite(amount) || amount === 0) return { error: `Enter an amount for “${description}”.`, status: 400 };
    items.push({
      description,
      detail: String(row?.detail || '').trim().slice(0, 200),
      // The office types a discount as a plain figure; the sign is ours.
      amountCents: discount ? -Math.abs(amount) : Math.abs(amount),
      studentName: was?.studentName || '',
      enrollmentId: was?.enrollmentId || null,
      kind: was?.kind || (discount ? 'discount' : 'other'),
    });
  }
  const subtotalCents = sumCents(items);
  if (subtotalCents < STRIPE_MIN_CENTS) {
    return { error: 'The total has to be more than zero. To bill nothing, void the invoice instead.', status: 400 };
  }

  const standing = (list) => JSON.stringify(list.filter(isAutoDiscount).map((it) => [it.description, it.amountCents]));
  const saved = await Invoice.findOneAndUpdate(
    { _id: invoice._id, status: 'draft', subtotalCents: seenSubtotalCents },
    {
      $set: {
        items,
        subtotalCents,
        onlineFeeCents: convenienceFeeFor(subtotalCents, null),
        discountsEdited: invoice.discountsEdited || standing(before) !== standing(items),
      },
    },
    { new: true },
  );
  if (!saved) return { error: 'This invoice changed while you were editing it. Reload and try again.', status: 409 };

  // The seat records what it costs, so it follows its tuition line.
  for (const it of items) {
    if (it.kind === 'tuition' && it.enrollmentId) {
      await Enrollment.updateOne(
        { _id: it.enrollmentId, paymentStatus: 'pending' },
        { amountPaid: it.amountCents / 100 },
      );
    }
  }
  return { invoice: saved };
}

// Send a draft: it becomes a real bill, due two weeks from now, and the family
// is emailed. Claiming it first means a double click cannot send it twice; if
// the email fails it goes back to being a draft, so nobody owes a bill they were
// never told about. Returns { error, status } or { invoice }.
export async function issueDraft(id) {
  const now = new Date();
  const invoice = await Invoice.findOneAndUpdate(
    { _id: id, status: 'draft' },
    { $set: { status: 'open', issuedAt: now, dueAt: dueFrom(now), sentAt: now } },
    { new: true },
  );
  if (!invoice) return { error: 'That invoice was already sent or cancelled.', status: 409 };

  let failure = null;
  try {
    const sent = await sendInvoiceEmail(invoice, billSummary(invoice));
    if (!sent) failure = { error: 'This family has no email on file.', status: 400 };
  } catch (err) {
    console.error('Invoice send failed:', invoice.number, err?.message || err);
    failure = { error: 'The email could not be sent. Try again.', status: 502 };
  }
  if (!failure) return { invoice };

  await Invoice.updateOne(
    { _id: invoice._id, status: 'open', stripePaymentIntentId: null },
    { $set: { status: 'draft', dueAt: null, sentAt: null } },
  );
  return failure;
}

// What the bill is for, in the email's first sentence: the class when there is
// one, nothing when the lines below say it better.
export function billSummary(invoice) {
  const classes = new Set(
    invoice.items.filter((it) => it.kind === 'tuition').map((it) => it.description.split(' — ')[0]),
  );
  return classes.size === 1 ? [...classes][0] : '';
}

// Remove one seat from a bill that may cover several, recompute, and re-decide
// the discounts. Returns { invoice, voided } — voided when that was the last
// seat, so the whole bill goes. Only touches an unpaid bill (the caller guards
// 'processing'); a paid bill's seats are settled and stay.
export async function removeSeatFromInvoice({ invoice, enrollmentId }) {
  const ids = (invoice.enrollmentIds?.length ? invoice.enrollmentIds : [invoice.enrollmentId].filter(Boolean))
    .map(String)
    .filter((id) => id !== String(enrollmentId));

  if (ids.length === 0) {
    invoice.status = 'void';
    invoice.voidedAt = new Date();
    await invoice.save();
    return { invoice, voided: true };
  }

  const remaining = ids.map((id) => new mongoose.Types.ObjectId(id));
  const enrs = await Enrollment.find({ _id: { $in: remaining } }).select('studentName classId').lean();
  const names = new Set(enrs.map((e) => e.studentName));

  // Keep only the lines of the seats that remain. Older lines do not name their
  // seat: those go by studentName, a legacy line without one is matched by its ' · <name>'
  // suffix, and anything unattributable is kept (better an extra line to review
  // than a silently dropped charge).
  const kept = invoice.items
    .filter((it) => it.kind !== 'discount')
    .filter((it) => {
      if (it.enrollmentId) return ids.includes(String(it.enrollmentId));
      if (it.kind !== 'tuition') return true;
      const who = it.studentName || (it.description.includes(' · ') ? it.description.split(' · ').pop() : null);
      return !who || names.has(who);
    });

  invoice.enrollmentId = remaining[0];
  invoice.enrollmentIds = remaining;
  invoice.items = await withDiscounts(invoice, kept);
  invoice.subtotalCents = sumCents(invoice.items);
  invoice.onlineFeeCents = convenienceFeeFor(invoice.subtotalCents, null);
  invoice.studentName = [...names].join(', ');
  await invoice.save();
  return { invoice, voided: false };
}

// ── Assigned session packs: the pending credit's lifecycle ─────────
// Money in → sessions on. The pipeline-update flips pending off and copies
// totalSessions into remainingSessions in one atomic write, so a webhook
// redelivery (or mark-paid racing the webhook) can never top a balance back up.
export async function activateInvoiceCredit(invoice) {
  if (!invoice?.creditId) return null;
  return SessionCredit.findOneAndUpdate(
    { _id: invoice.creditId, pending: true },
    [{ $set: { pending: false, remainingSessions: '$totalSessions' } }],
    { new: true },
  );
}

// A voided assignment takes its unfulfilled promise with it. Only a pending
// credit can be deleted — once activated, the sessions belong to the family.
export async function releaseInvoiceCredit(invoice) {
  if (!invoice?.creditId) return { deletedCount: 0 };
  return SessionCredit.deleteOne({ _id: invoice.creditId, pending: true });
}

// Build the draft bill for one class seat. Nothing reaches the family until the
// office sends it.
export async function createClassInvoice({ user, enrollment, cls, priceOption = null, issuedBy = '', notes = '' }) {
  const lines = seatLines({
    cls,
    enrollmentId: enrollment._id,
    studentName: enrollment.studentName,
    dayChoice: enrollment.dayChoice,
    priceOption,
  });
  const discounts = await quarterlyDiscountLines({
    userId: user._id ?? user,
    quarter: cls.quarter || '',
    baseCents: sumCents(lines),
  });
  return createInvoice({
    draft: true,
    userId: user._id ?? user,
    studentName: enrollment.studentName,
    items: [...lines, ...discounts],
    onlineFeeCents: cls?.onlineFeeCents ?? null,
    enrollmentId: enrollment._id,
    classId: cls._id,
    quarter: cls.quarter || '',
    issuedBy,
    notes,
  });
}

// Email the family this invoice AS IT STANDS. The office sends it by hand from
// the invoices console so a bill built up over several enrollments is announced
// once, accurately, rather than per seat.
export async function sendInvoiceEmail(invoice, summary = '') {
  const user = await User.findById(invoice.userId).select('email firstName lastName name');
  if (!user?.email) return false;
  const parentName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || 'there';
  await sendInvoiceIssued({
    to: user.email,
    parentName,
    studentName: invoice.studentName,
    invoiceNumber: invoice.number,
    summary,
    items: invoice.items,
    cardTotalCents: quoteFor(invoice.subtotalCents, 'card', invoice.onlineFeeCents).totalCents,
    subtotalCents: invoice.subtotalCents,
    dueAt: invoice.dueAt,
    siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
  });
  return true;
}

// Email the family that a bill they were sent is cancelled, naming the seats on
// it they still hold. Returns false when there is no address to send to.
export async function sendCancelledEmail(invoice, message = '') {
  const user = await User.findById(invoice.userId).select('email firstName lastName name');
  if (!user?.email) return false;
  const ids = invoice.enrollmentIds?.length ? invoice.enrollmentIds : [invoice.enrollmentId].filter(Boolean);
  const seats = await Enrollment.find({ _id: { $in: ids }, paymentStatus: { $ne: 'refunded' } })
    .populate('classId', 'name')
    .lean();
  await sendInvoiceCancelled({
    to: user.email,
    parentName: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || 'there',
    invoiceNumber: invoice.number,
    amountCents: invoice.subtotalCents,
    seats: seats
      .filter((s) => s.classId)
      .map((s) => ({ studentName: s.studentName, className: s.classId.name })),
    message,
    siteUrl: process.env.SITE_URL || 'https://www.dotorischool.org',
  });
  return true;
}

// What the family owes right now for a given method, plus everything the UI
// needs to explain it. Kept here so the portal, the API and the emails all
// derive the same numbers from the same place.
export function invoiceTotals(invoice, method) {
  const q = quoteFor(invoice.subtotalCents, method, invoice.onlineFeeCents);
  return {
    subtotalCents: q.subtotalCents,
    adjustmentCents: q.adjustmentCents,
    adjustmentLabel: q.adjustmentLabel,
    totalCents: q.totalCents,
  };
}

// Stripe's minimum charge. Below this the intent is rejected, so the UI must
// offer an alternative rather than a dead pay button.
export const STRIPE_MIN_CENTS = 50;

export function isPayable(invoice) {
  return (
    invoice &&
    invoice.status === 'open' &&
    invoice.subtotalCents >= STRIPE_MIN_CENTS
  );
}

// Shape an invoice for the client. Never leaks Mongo ids beyond the one the
// portal routes on, and pre-computes both quotes so the picker is instant.
export function serializeInvoice(inv) {
  return {
    id: String(inv._id),
    number: inv.number,
    studentName: inv.studentName,
    items: (inv.items || []).map((i) => ({
      description: i.description,
      detail: i.detail,
      amountCents: i.amountCents,
      kind: i.kind,
    })),
    subtotalCents: inv.subtotalCents,
    status: inv.status,
    // The seat this bill was raised for, so the portal can tell that a paid
    // invoice and the enrollment row beside it are one and the same payment.
    enrollmentId: inv.enrollmentId ? String(inv.enrollmentId) : null,
    dueAt: inv.dueAt,
    sentAt: inv.sentAt,
    issuedAt: inv.issuedAt,
    paidAt: inv.paidAt,
    paymentMethod: inv.paymentMethod,
    adjustmentCents: inv.adjustmentCents,
    adjustmentLabel: inv.adjustmentLabel,
    totalPaidCents: inv.totalPaidCents,
    lastPaymentError: inv.lastPaymentError || '',
    onlineFeeCents: inv.onlineFeeCents,
    payments: (inv.payments || []).map((p) => ({
      at: p.at,
      amountCents: p.amountCents,
    })),
    quotes: {
      card: quoteFor(inv.subtotalCents, 'card', inv.onlineFeeCents),
      ach: quoteFor(inv.subtotalCents, 'ach', inv.onlineFeeCents),
    },
  };
}
