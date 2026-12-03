import dbConnect from '@/lib/db';
import Class from '@/lib/models/Class';
import Enrollment from '@/lib/models/Enrollment';
import SiteSetting from '@/lib/models/SiteSetting';
import { termLabel } from '@/lib/registration';
import { buildScheduleDays, visibleScheduleColumns } from '@/lib/timetable';

// Which weekly timetable the public Programs page shows, and the data for it.
//
// The office picks a term in the class catalog. Until it does, the page keeps
// the built-in Fall 2026 sheet hardcoded in LiteracyClient ('legacy'), so a
// deploy changes nothing for visitors and nothing has to be backfilled.

export const PUBLIC_SCHEDULE_KEY = 'publicScheduleQuarter';

// The office's line under the timetable heading ("Classes begin Monday,
// January 4 · 12-week quarter"), English and Korean. Catalog timetable only;
// the built-in sheet never shows it.
export const PUBLIC_SCHEDULE_NOTE_KEY = 'publicScheduleNote';
export const PUBLIC_SCHEDULE_NOTE_KO_KEY = 'publicScheduleNoteKo';
export const PUBLIC_SCHEDULE_NOTE_MAX = 160;

// The chosen term slug, or null for the built-in sheet.
export async function getPublicScheduleQuarter() {
  await dbConnect();
  const setting = await SiteSetting.findById(PUBLIC_SCHEDULE_KEY).lean();
  const v = setting?.value;
  return typeof v === 'string' && v ? v : null;
}

// → { note, noteKo }, each '' when unset. Stored as typed (trimmed); the
// Korean-falls-back-to-English rule is the page's, so the admin sees blanks.
export async function getPublicScheduleNotes() {
  await dbConnect();
  const rows = await SiteSetting.find({
    _id: { $in: [PUBLIC_SCHEDULE_NOTE_KEY, PUBLIC_SCHEDULE_NOTE_KO_KEY] },
  }).lean();
  const value = (key) => {
    const v = rows.find((r) => r._id === key)?.value;
    return typeof v === 'string' ? v.trim() : '';
  };
  return { note: value(PUBLIC_SCHEDULE_NOTE_KEY), noteKo: value(PUBLIC_SCHEDULE_NOTE_KO_KEY) };
}

// → { source: 'legacy' } or
//   { source: 'catalog', quarter, termLabel, days, note, noteKo }.
// Any failure falls back to 'legacy': a public page that renders last term's
// sheet is better than one that errors.
export async function getPublicSchedule() {
  try {
    const quarter = await getPublicScheduleQuarter();
    if (!quarter) return { source: 'legacy' };

    const [classes, notes] = await Promise.all([
      Class.find({
        quarter,
        active: true,
        'scheduleSlots.0': { $exists: true },
      }).lean(),
      getPublicScheduleNotes(),
    ]);

    // Pending and paid enrollments both hold a seat; refunded ones free it.
    // The same count GET /api/classes/literacy-seats gives the built-in sheet.
    const enrolledById = {};
    if (classes.length) {
      const counts = await Enrollment.aggregate([
        { $match: { classId: { $in: classes.map((c) => c._id) }, paymentStatus: { $in: ['pending', 'paid'] } } },
        { $group: { _id: '$classId', n: { $sum: 1 } } },
      ]);
      for (const c of counts) enrolledById[c._id.toString()] = c.n;
    }

    return {
      source: 'catalog',
      quarter,
      termLabel: termLabel(quarter),
      ...visibleScheduleColumns(buildScheduleDays(classes, enrolledById)),
      note: notes.note,
      noteKo: notes.noteKo,
    };
  } catch (err) {
    console.error('Public schedule error:', err);
    return { source: 'legacy' };
  }
}
