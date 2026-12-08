import dbConnect from '@/lib/db';
import Class from '@/lib/models/Class';
import SiteSetting from '@/lib/models/SiteSetting';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';
import {
  PUBLIC_SCHEDULE_KEY,
  PUBLIC_SCHEDULE_NOTE_KEY,
  PUBLIC_SCHEDULE_NOTE_KO_KEY,
  PUBLIC_SCHEDULE_NOTE_MAX,
  PUBLIC_SCHEDULE_HIDDEN_KEY,
  getPublicScheduleQuarter,
  getPublicScheduleNotes,
  getPublicScheduleHidden,
} from '@/lib/publicSchedule';

export const dynamic = 'force-dynamic';

// Which term's catalog the public Programs timetable is built from. null keeps
// the built-in Fall 2026 sheet. The choice is explicit, never "the latest term",
// because it changes the live public page and the office decides when a term's
// placements are ready to be seen.

// Same shape as Class.quarter: 'fall-2026', 'winter-2027'.
const QUARTER_RE = /^[a-z]+-\d{4}$/;

// { quarter, terms: [{ quarter, total, placed }], note, noteKo, hidden }:
// active classes per term, how many of them have at least one timetable time,
// the line under the timetable heading, and whether the office has hidden the
// timetable behind a "Coming soon" card.
async function snapshot() {
  const [quarter, notes, hidden, rows] = await Promise.all([
    getPublicScheduleQuarter(),
    getPublicScheduleNotes(),
    getPublicScheduleHidden(),
    Class.aggregate([
      { $match: { active: true } },
      {
        $group: {
          _id: '$quarter',
          total: { $sum: 1 },
          placed: {
            $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ['$scheduleSlots', []] } }, 0] }, 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);
  return {
    quarter,
    terms: rows.map((r) => ({ quarter: r._id, total: r.total, placed: r.placed })),
    note: notes.note,
    noteKo: notes.noteKo,
    hidden,
  };
}

// Trimmed and capped, like the class form's timetable text. Blank clears it.
const cleanNote = (v) => String(v ?? '').trim().slice(0, PUBLIC_SCHEDULE_NOTE_MAX);

// GET /api/admin/public-schedule
export async function GET() {
  if (!(await getAdminUser())) return forbidden();

  try {
    await dbConnect();
    return Response.json(await snapshot());
  } catch (err) {
    console.error('Public schedule fetch error:', err);
    return Response.json({ error: 'Failed to load the public timetable setting.' }, { status: 500 });
  }
}

// PUT /api/admin/public-schedule
//   body { quarter?: 'winter-2027' | null, note?: string, noteKo?: string,
//          hidden?: boolean }
// Only the keys sent are saved, so the line under the heading can change
// without touching (or re-confirming) which term is live. A body with none of
// them is the same 400 as a bad term.
export async function PUT(request) {
  const admin = await getAdminUser();
  if (!admin) return forbidden();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const has = (k) => body !== null && typeof body === 'object' && Object.hasOwn(body, k);
  const values = {};

  if (has('quarter') || !(has('note') || has('noteKo') || has('hidden'))) {
    const raw = body?.quarter;
    const quarter = raw === null || raw === '' ? null : String(raw ?? '').trim();
    if (quarter !== null && !QUARTER_RE.test(quarter)) {
      return Response.json({ error: 'Pick a term, or the built-in sheet.' }, { status: 400 });
    }
    values[PUBLIC_SCHEDULE_KEY] = quarter;
  }
  if (has('note')) values[PUBLIC_SCHEDULE_NOTE_KEY] = cleanNote(body.note);
  if (has('noteKo')) values[PUBLIC_SCHEDULE_NOTE_KO_KEY] = cleanNote(body.noteKo);
  if (has('hidden')) {
    if (typeof body.hidden !== 'boolean') {
      return Response.json({ error: 'Invalid request.' }, { status: 400 });
    }
    values[PUBLIC_SCHEDULE_HIDDEN_KEY] = body.hidden;
  }

  const adminName =
    [admin.firstName, admin.lastName].filter(Boolean).join(' ') || admin.name || admin.email;

  try {
    await dbConnect();
    await Promise.all(
      Object.entries(values).map(([key, value]) =>
        SiteSetting.findByIdAndUpdate(
          key,
          { $set: { value, updatedBy: adminName, updatedAt: new Date() } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        ),
      ),
    );
    return Response.json({ ok: true, ...(await snapshot()) });
  } catch (err) {
    console.error('Public schedule save error:', err);
    return Response.json({ error: 'Failed to save the public timetable setting.' }, { status: 500 });
  }
}
