import dbConnect from '@/lib/db';
import Class from '@/lib/models/Class';
import { getAdminUser, forbidden } from '@/lib/auth-helpers';
import { legacyPlacement } from '@/lib/literacySlots';

export const dynamic = 'force-dynamic';

// A class's public-timetable placement, carried into the new term so a term
// built by copying keeps its grid. A Fall 2026 class that predates placements
// has only a scheduleKey; its cell on the built-in sheet fills the blanks, so
// copying Fall 2026 forward arrives already placed. Anything the source class
// set itself wins over the sheet.
function timetableCopy(c) {
  const own = {
    scheduleSlots: (c.scheduleSlots || []).map(({ day, start, end }) => ({ day, start, end })),
    level: c.level || '',
    gradeBand: c.gradeBand || '',
    scheduleTitle: c.scheduleTitle || '',
    scheduleTitleKo: c.scheduleTitleKo || '',
    scheduleNote: c.scheduleNote || '',
    scheduleNoteKo: c.scheduleNoteKo || '',
    scheduleTeacher: c.scheduleTeacher || '',
    scheduleTeacherKo: c.scheduleTeacherKo || '',
    scheduleOrder: Number(c.scheduleOrder) || 0,
    // Never carried: a class is not new in the term it was copied into.
    scheduleNew: false,
  };
  const legacy = own.scheduleSlots.length === 0 && c.scheduleKey ? legacyPlacement(c.scheduleKey) : null;
  if (!legacy) return own;
  return {
    ...own,
    scheduleSlots: legacy.scheduleSlots,
    level: own.level || legacy.level,
    gradeBand: own.gradeBand || legacy.gradeBand,
    scheduleTitle: own.scheduleTitle || legacy.scheduleTitle,
    scheduleTitleKo: own.scheduleTitleKo || legacy.scheduleTitleKo,
  };
}

// POST /api/admin/classes/duplicate  body { fromQuarter, toQuarter }
// Copies a whole term's catalog into the next one. Setting up a new quarter
// otherwise means retyping a dozen classes by hand, which is where the price
// field quietly gets left at 0.
//
// Names are reused as-is, so re-running is guarded: a class whose (name,
// quarter) already exists in the target term is skipped rather than duplicated.
export async function POST(request) {
  if (!(await getAdminUser())) return forbidden();

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const fromQuarter = body?.fromQuarter?.toString().trim();
  const toQuarter = body?.toQuarter?.toString().trim();
  if (!fromQuarter || !toQuarter) {
    return Response.json({ error: 'Pick both a source and a target term.' }, { status: 400 });
  }
  if (fromQuarter === toQuarter) {
    return Response.json({ error: 'Source and target term must differ.' }, { status: 400 });
  }

  try {
    await dbConnect();
    const source = await Class.find({ quarter: fromQuarter }).lean();
    if (source.length === 0) {
      return Response.json({ error: 'That term has no classes to copy.' }, { status: 404 });
    }

    const existing = new Set(
      (await Class.find({ quarter: toQuarter }).select('name').lean()).map((c) => c.name),
    );

    const toCreate = source
      .filter((c) => !existing.has(c.name))
      .map((c) => ({
        name: c.name,
        category: c.category,
        quarter: toQuarter,
        schedule: c.schedule,
        description: c.description,
        price: c.price,
        materialsFee: c.materialsFee,
        priceMax: c.priceMax,
        earlyBirdPrice: c.earlyBirdPrice,
        onlineFeeCents: c.onlineFeeCents,
        capacity: c.capacity,
        // scheduleKey is NOT carried over: it ties a class to a cell of the
        // built-in Fall 2026 sheet, and a second term holding the same key
        // would feed its seat count into that cell. The copy's placement comes
        // from scheduleSlots instead (filled from the key just below).
        ...timetableCopy(c),
        // Enrollment counts and manual overrides belong to the old term.
        manualEnrolled: null,
        active: c.active,
      }));

    const created = toCreate.length ? await Class.insertMany(toCreate) : [];

    return Response.json({
      ok: true,
      created: created.length,
      skipped: source.length - toCreate.length,
    });
  } catch (err) {
    console.error('Class duplicate error:', err);
    return Response.json({ error: 'Failed to copy the term.' }, { status: 500 });
  }
}
