import dbConnect from '@/lib/db';
import RegistrationWindow from '@/lib/models/RegistrationWindow';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';
import { windowFromDates, serializeWindow } from '@/lib/registration';

export const dynamic = 'force-dynamic';

// The office sets, per term, the dates between which families may request a
// group-class seat themselves. This only gates the family's ask
// (POST /api/family/enrollment-requests); the office's own placements and
// approvals never look at it.

// Same shape as Class.quarter: 'fall-2026', 'winter-2027'.
const QUARTER_RE = /^[a-z]+-\d{4}$/;

// GET /api/admin/registration-windows: every stored period.
export async function GET() {
  if (!(await getAdminUser())) return forbidden();

  try {
    await dbConnect();
    const rows = await RegistrationWindow.find().sort({ quarter: 1 }).lean();
    const now = new Date();
    return Response.json({ windows: rows.map((w) => serializeWindow(w.quarter, w, now)) });
  } catch (err) {
    console.error('Registration windows fetch error:', err);
    return Response.json({ error: 'Failed to load registration periods.' }, { status: 500 });
  }
}

// PUT /api/admin/registration-windows  body { quarter, opensOn, closesOn }
// Both dates are "YYYY-MM-DD", read as Pacific days. Setting a term again
// replaces its period.
export async function PUT(request) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const quarter = (body?.quarter || '').toString().trim();
  if (!QUARTER_RE.test(quarter)) {
    return Response.json({ error: 'Pick a term.' }, { status: 400 });
  }

  const dates = windowFromDates(body?.opensOn, body?.closesOn);
  if (dates.error) return Response.json({ error: dates.error }, { status: 400 });

  const adminName =
    [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.name || admin.email;

  try {
    await dbConnect();
    const win = await RegistrationWindow.findOneAndUpdate(
      { quarter },
      { $set: { opensAt: dates.opensAt, closesAt: dates.closesAt, updatedBy: adminName, updatedAt: new Date() } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return Response.json({ ok: true, window: serializeWindow(quarter, win) });
  } catch (err) {
    console.error('Registration window save error:', err);
    return Response.json({ error: 'Failed to save the registration period.' }, { status: 500 });
  }
}

// DELETE /api/admin/registration-windows?quarter=  the term goes back to closed
// for family requests. Fine to call when nothing is stored.
export async function DELETE(request) {
  if (!(await getAdminUser())) return forbidden();

  const { searchParams } = new URL(request.url);
  const quarter = (searchParams.get('quarter') || '').trim();
  if (!QUARTER_RE.test(quarter)) {
    return Response.json({ error: 'Pick a term.' }, { status: 400 });
  }

  try {
    await dbConnect();
    await RegistrationWindow.deleteOne({ quarter });
    return Response.json({ ok: true });
  } catch (err) {
    console.error('Registration window delete error:', err);
    return Response.json({ error: 'Failed to clear the registration period.' }, { status: 500 });
  }
}
