import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Invoice from '@/lib/models/Invoice';
import User from '@/lib/models/User';
import { createInvoice } from '@/lib/invoicing';
import RegistrationWindow from '@/lib/models/RegistrationWindow';
import { currentTerm, termLabel, termOrder } from '@/lib/registration';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

// One row for the office's screens, with the family attached so nobody needs a
// second lookup to chase a bill.
function toRow(i, now) {
  return {
    id: String(i._id),
    number: i.number,
    quarter: i.quarter || '',
    studentName: i.studentName,
    family:
      [i.userId?.firstName, i.userId?.lastName].filter(Boolean).join(' ') ||
      i.userId?.name ||
      i.userId?.email ||
      'Unknown family',
    email: i.userId?.email || '',
    items: (i.items || []).map((it) => ({
      description: it.description,
      detail: it.detail || '',
      amountCents: it.amountCents,
      kind: it.kind,
    })),
    subtotalCents: i.subtotalCents,
    status: i.status,
    // Overdue is derived, not stored — a stored flag would need a cron to stay
    // true and would be wrong the moment a due date is edited.
    overdue: Boolean(i.status === 'open' && i.dueAt && new Date(i.dueAt).getTime() < now),
    dueAt: i.dueAt,
    sentAt: i.sentAt,
    issuedAt: i.issuedAt,
    paidAt: i.paidAt,
    paymentMethod: i.paymentMethod,
    adjustmentCents: i.adjustmentCents,
    totalPaidCents: i.totalPaidCents,
    lastPaymentError: i.lastPaymentError || '',
  };
}

// GET /api/admin/invoices?status=open&quarter=fall-2026
// One term's bills, newest first, and that term's money. Without `quarter` it is
// the term whose registration started last, so the figures begin at $0 the day a
// new term opens; 'all' is every term together. A bill belongs to the term it is
// for, whenever it is paid. `drafts` are the bills still waiting to be sent,
// oldest first, whatever the filters say.
export async function GET(request) {
  if (!(await getAdminUser())) return forbidden();

  await dbConnect();
  void User;

  const { searchParams } = new URL(request.url);
  const now = Date.now();

  // The stat cards sit above the status filter and each names a different
  // status, so they come from every bill of the term, never from the rows below.
  const sumWhen = (status, field) => ({
    $sum: { $cond: [{ $eq: ['$status', status] }, { $ifNull: [field, 0] }, 0] },
  });
  const [byTerm, windows] = await Promise.all([
    Invoice.aggregate([
      { $match: { status: { $ne: 'draft' } } },
      {
        $group: {
          _id: { $ifNull: ['$quarter', ''] },
          outstandingCents: sumWhen('open', '$subtotalCents'),
          processingCents: sumWhen('processing', '$subtotalCents'),
          collectedCents: sumWhen('paid', '$totalPaidCents'),
        },
      },
    ]),
    RegistrationWindow.find().select('quarter opensAt').lean(),
  ]);

  const started = windows.filter((w) => new Date(w.opensAt).getTime() <= now).map((w) => w.quarter);
  const terms = [...new Set([...byTerm.map((t) => t._id), ...started])]
    .filter(Boolean)
    .sort((a, b) => termOrder(b) - termOrder(a));

  const asked = searchParams.get('quarter');
  const quarter = asked === 'all' || terms.includes(asked) ? asked : currentTerm(windows) || terms[0] || 'all';
  const inTerm = quarter === 'all' ? {} : { quarter };

  const total = (field, rows) => rows.reduce((sum, r) => sum + r[field], 0);
  const mine = quarter === 'all' ? byTerm : byTerm.filter((t) => t._id === quarter);

  const status = searchParams.get('status');
  const filter = {
    ...inTerm,
    status: ['open', 'processing', 'paid', 'void'].includes(status) ? status : { $ne: 'draft' },
  };

  const [invoices, drafts] = await Promise.all([
    Invoice.find(filter)
      .populate('userId', 'firstName lastName name email phone')
      .sort({ issuedAt: -1 })
      .limit(500)
      .lean(),
    Invoice.find({ status: 'draft' })
      .populate('userId', 'firstName lastName name email phone')
      .sort({ issuedAt: 1 })
      .lean(),
  ]);

  return Response.json({
    invoices: invoices.map((i) => toRow(i, now)),
    drafts: drafts.map((i) => toRow(i, now)),
    quarter,
    terms: terms.map((value) => ({ value, label: termLabel(value) })),
    totals: {
      outstandingCents: total('outstandingCents', mine),
      processingCents: total('processingCents', mine),
      collectedCents: total('collectedCents', mine),
      // What is still owed for other terms, so a late bill is not lost from view.
      otherOutstandingCents: total('outstandingCents', byTerm) - total('outstandingCents', mine),
    },
  });
}

// POST /api/admin/invoices: raise a bill by hand.
//
// Class seats invoice themselves, but plenty does not: a make-up session,
// materials, a deposit, a late fee, a term settled outside the catalog. Without
// this the office's only way to bill for those is to fake a class.
export async function POST(request) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  await dbConnect();

  // Address the family by id or by email — the office thinks in email addresses.
  let family = null;
  if (body?.userId && mongoose.isValidObjectId(body.userId)) {
    family = await User.findById(body.userId).select('_id email firstName lastName name students familyId');
  } else if (body?.email) {
    family = await User.findOne({ email: body.email.toString().trim().toLowerCase() })
      .select('_id email firstName lastName name students familyId');
  }
  // A second parent's email bills the family it is linked to.
  if (family?.familyId) {
    family = await User.findById(family.familyId).select('_id email firstName lastName name students');
  }
  if (!family) {
    return Response.json({ error: 'No family found for that email.' }, { status: 404 });
  }

  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    return Response.json({ error: 'Add at least one line item.' }, { status: 400 });
  }

  const dueInDays = Number.isFinite(Number(body?.dueInDays)) ? Math.max(0, Math.round(Number(body.dueInDays))) : 14;

  try {
    const invoice = await createInvoice({
      userId: family._id,
      studentName: (body?.studentName || '').toString().trim(),
      items: items.map((i) => ({
        description: i.description,
        detail: i.detail,
        // The form collects dollars because that is what a human types.
        amountCents: Math.round(Number(i.amount) * 100),
        kind: i.kind || 'other',
      })),
      onlineFeeCents:
        body?.onlineFee === undefined || body?.onlineFee === '' || body?.onlineFee === null
          ? null
          : Math.round(Number(body.onlineFee) * 100),
      dueInDays,
      summary: (body?.summary || '').toString().trim(),
      issuedBy: [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.name || admin.email,
      notes: (body?.notes || '').toString().trim().slice(0, 500),
    });

    if (!invoice) {
      return Response.json({ error: 'Every line came to $0 — nothing to bill.' }, { status: 400 });
    }

    return Response.json(
      {
        ok: true,
        invoice: {
          id: String(invoice._id),
          number: invoice.number,
          subtotalCents: invoice.subtotalCents,
          onlineFeeCents: invoice.onlineFeeCents,
        },
        emailedTo: family.email,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error('Ad-hoc invoice creation failed:', err);
    return Response.json({ error: 'Could not raise the invoice.' }, { status: 500 });
  }
}
