import dbConnect from '@/lib/db';
import RegistrationWindow from '@/lib/models/RegistrationWindow';
import { serializeWindow } from '@/lib/registration';

export const dynamic = 'force-dynamic';

// GET /api/registration-windows: each term's registration period, keyed by term.
// No sign-in: the dates are public information, and the family catalog only
// uses them to decide what to show. The request API enforces them itself.
// Read-only on purpose; the office sets them at /api/admin/registration-windows.
export async function GET() {
  try {
    await dbConnect();
    const rows = await RegistrationWindow.find().lean();
    const now = new Date();
    const windows = {};
    for (const w of rows) windows[w.quarter] = serializeWindow(w.quarter, w, now);
    return Response.json({ windows });
  } catch (err) {
    console.error('Registration windows fetch error:', err);
    return Response.json({ error: 'Failed to load registration periods.' }, { status: 500 });
  }
}
