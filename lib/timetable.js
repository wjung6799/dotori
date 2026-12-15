// The public weekly timetable as the class catalog describes it: each Class
// carries its own placement (scheduleSlots + level, grade badge, title, note),
// and the Programs page lays out one term's classes from that.
//
// Pure on purpose, no imports: the admin editor (client), the class APIs, the
// Class model and lib/publicSchedule.js all read the same day keys, the same
// validation and the same "4:30–5:50" formatting, so the admin's summary of a
// class can never disagree with what the public page prints.

// Mon → Sun: the order the public grid's columns run in.
export const TIMETABLE_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const DAY_SHORT = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const DAY_LONG = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const TIMETABLE_LEVELS = ['acorn', 'sprout', 'sapling', 'oak'];
export const GRADE_BANDS = ['k1', 'g23', 'g45', 'g68'];

// A level implies its grade badge, so the office only picks a badge when it
// differs (or when there is no level, like the Korean class).
export const LEVEL_GRADE = { acorn: 'k1', sprout: 'g23', sapling: 'g45', oak: 'g68' };

// 24-hour "HH:MM", what <input type="time"> sends. Zero-padded, so two of them
// compare in time order as plain strings.
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MAX_SLOTS = 12;

const TEXT_FIELDS = [
  'scheduleTitle',
  'scheduleTitleKo',
  'scheduleNote',
  'scheduleNoteKo',
  'scheduleTeacher',
  'scheduleTeacherKo',
];
const TEXT_MAX = 80;

// scheduleOrder only breaks ties between classes that start together, so a
// small range is plenty and keeps a typo from meaning anything.
const MAX_ORDER = 99;

// Mon–Fri always. Saturday and Sunday appear only when something is placed on
// them; a Sunday brings an empty Saturday along so the days stay contiguous.
const MIN_COLUMNS = 5;

// What the public page draws from buildScheduleDays' columns: Mon–Fri, plus a
// weekend day only when it has a class. A Sunday class alone would otherwise
// bring an empty Saturday column, which reads as a day with nothing on.
// dayIndexes[i] is column i's index into TIMETABLE_DAYS, for its heading.
export function visibleScheduleColumns(days) {
  const all = Array.isArray(days) ? days : [];
  const dayIndexes = all.map((_, i) => i).filter((i) => i < MIN_COLUMNS || all[i].length > 0);
  return { days: dayIndexes.map((i) => all[i]), dayIndexes };
}

// '16:30' → '4:30', '09:00' → '9:00', '12:00' → '12:00'. The timetable prints
// 12-hour times without am/pm, the way the school's printed sheet does.
export function clockLabel(hhmm) {
  if (!HHMM.test(hhmm || '')) return '';
  const [h, m] = hhmm.split(':');
  return `${((Number(h) + 11) % 12) + 1}:${m}`;
}

// '16:30', '17:50' → '4:30–5:50' (en dash, as on the page).
export function timeRange(start, end) {
  return `${clockLabel(start)}–${clockLabel(end)}`;
}

// Stored slots that are well formed, in day-then-time order. Anything odd is
// skipped rather than allowed to break the public page.
function validSlots(slots) {
  if (!Array.isArray(slots)) return [];
  return slots
    .filter(
      (s) =>
        s &&
        TIMETABLE_DAYS.includes(s.day) &&
        HHMM.test(s.start || '') &&
        HHMM.test(s.end || '') &&
        s.end > s.start,
    )
    .sort(
      (a, b) =>
        TIMETABLE_DAYS.indexOf(a.day) - TIMETABLE_DAYS.indexOf(b.day) ||
        a.start.localeCompare(b.start) ||
        a.end.localeCompare(b.end),
    );
}

// The admin's one-line summary of where a class sits: "Mon 4:30–5:50",
// "Mon–Fri 7:30–8:30", "Sat (5 times)". '' when it is not placed.
export function describeSlots(slots) {
  const byDay = new Map();
  for (const s of validSlots(slots)) {
    const times = byDay.get(s.day) || [];
    const t = timeRange(s.start, s.end);
    if (!times.includes(t)) times.push(t);
    byDay.set(s.day, times);
  }
  // Consecutive days at the same single time read as a range, so the 1:1
  // lessons say "Mon–Fri 7:30–8:30" instead of five entries.
  const runs = [];
  for (const day of TIMETABLE_DAYS) {
    const times = byDay.get(day);
    if (!times) continue;
    const label = times.length === 1 ? times[0] : `(${times.length} times)`;
    const prev = runs[runs.length - 1];
    if (prev && prev.label === label && TIMETABLE_DAYS.indexOf(prev.to) === TIMETABLE_DAYS.indexOf(day) - 1) {
      prev.to = day;
    } else {
      runs.push({ from: day, to: day, label });
    }
  }
  return runs
    .map((r) => `${DAY_SHORT[r.from]}${r.to !== r.from ? `–${DAY_SHORT[r.to]}` : ''} ${r.label}`)
    .join(' · ');
}

// Validates the timetable fields of a class create/update body. Only keys the
// body actually carries come back, so a partial PUT (the Hide/Show toggle)
// leaves the placement alone. → { fields } or { error } with a sentence the
// admin screen shows as is.
export function cleanTimetableFields(body) {
  const fields = {};

  if (body?.scheduleSlots !== undefined) {
    const raw = body.scheduleSlots === null ? [] : body.scheduleSlots;
    if (!Array.isArray(raw)) return { error: 'The timetable times must be a list.' };
    if (raw.length > MAX_SLOTS) {
      return { error: `A class can have at most ${MAX_SLOTS} timetable times.` };
    }
    const slots = [];
    const seen = new Set();
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i] || {};
      const n = `Timetable time ${i + 1}`;
      const day = String(s.day ?? '').trim().toLowerCase();
      const start = String(s.start ?? '').trim();
      const end = String(s.end ?? '').trim();
      if (!TIMETABLE_DAYS.includes(day)) return { error: `${n} needs a day.` };
      const where = `${n} (${DAY_LONG[day]})`;
      if (!HHMM.test(start)) return { error: `${where} needs a start time.` };
      if (!HHMM.test(end)) return { error: `${where} needs an end time.` };
      if (end <= start) return { error: `${where} must end after it starts.` };
      const key = `${day} ${start} ${end}`;
      if (seen.has(key)) {
        return { error: `${DAY_LONG[day]} ${timeRange(start, end)} is listed twice on the timetable.` };
      }
      seen.add(key);
      slots.push({ day, start, end });
    }
    fields.scheduleSlots = slots;
  }

  if (body?.level !== undefined) {
    const level = String(body.level ?? '').trim();
    if (level && !TIMETABLE_LEVELS.includes(level)) return { error: 'Pick a timetable level from the list.' };
    fields.level = level;
  }

  if (body?.gradeBand !== undefined) {
    const band = String(body.gradeBand ?? '').trim();
    if (band && !GRADE_BANDS.includes(band)) return { error: 'Pick a grade badge from the list.' };
    fields.gradeBand = band;
  }

  for (const k of TEXT_FIELDS) {
    if (body?.[k] !== undefined) fields[k] = String(body[k] ?? '').trim().slice(0, TEXT_MAX);
  }

  // Only a real `true` marks a class New; "false", 1 or "yes" do not.
  if (body?.scheduleNew !== undefined) fields.scheduleNew = body.scheduleNew === true;

  // Order among classes that start at the same time; blank is 0.
  if (body?.scheduleOrder !== undefined) {
    const raw = body.scheduleOrder;
    const n = raw === null || raw === '' ? 0 : Number(raw);
    if (!Number.isInteger(n) || Math.abs(n) > MAX_ORDER) {
      return { error: `The timetable order must be a whole number from -${MAX_ORDER} to ${MAX_ORDER}.` };
    }
    fields.scheduleOrder = n;
  }

  return { fields };
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// One term's classes → the public grid's day columns.
//
// `classes` are plain Class objects (lean docs or equivalent); `enrolledById`
// maps a class id to its tally of seat-holding enrollments (pending + paid).
// A class's manualEnrolled, when not null, overrides the tally, the same rule
// as GET /api/classes/literacy-seats.
//
// Returns Mon→Sun columns, as many as reach the last day with anything but
// never fewer than Mon–Fri. A block is one class on one day; several slots of
// a class on one day share a block with several `times`. Blocks in a column
// run by earliest start; classes that start together go by scheduleOrder
// (lower first, default 0), then end time, then title, so the office can match
// a printed sheet that lists them in its own order.
export function buildScheduleDays(classes, enrolledById = {}) {
  const columns = TIMETABLE_DAYS.map(() => []);

  for (const c of classes || []) {
    if (!c || c.active === false) continue;
    const slots = validSlots(c.scheduleSlots);
    if (slots.length === 0) continue;

    const id = String(c._id ?? c.id ?? '');
    const title = text(c.scheduleTitle) || text(c.name);
    const note = text(c.scheduleNote);
    const teacher = text(c.scheduleTeacher);
    const level = TIMETABLE_LEVELS.includes(c.level) ? c.level : '';
    const gradeBand = GRADE_BANDS.includes(c.gradeBand) ? c.gradeBand : LEVEL_GRADE[level] || '';
    const block = {
      id,
      title,
      titleKo: text(c.scheduleTitleKo) || title,
      note,
      noteKo: text(c.scheduleNoteKo) || note,
      // The teacher's name, on its own line under the title.
      teacher,
      teacherKo: text(c.scheduleTeacherKo) || teacher,
      level,
      gradeBand,
      accent: level || (['korean', 'math'].includes(c.category) ? c.category : 'neutral'),
      // The "New" pill beside the grade badge.
      isNew: c.scheduleNew === true,
    };

    // A 1:1 entry's capacity counts lesson packs, not children in a room, so
    // printing it as "13 students max" would be a promise the school never made.
    const capacity = Number(c.capacity) || 0;
    if (c.category !== '1on1' && capacity > 0) {
      const enrolled = c.manualEnrolled != null ? Number(c.manualEnrolled) || 0 : Number(enrolledById[id]) || 0;
      block.max = capacity;
      block.seats = { enrolled, capacity };
    }

    // Kept beside the block, not in it: it only sorts, the page never shows it.
    const order = Number.isFinite(Number(c.scheduleOrder)) ? Number(c.scheduleOrder) : 0;

    const byDay = new Map();
    for (const s of slots) {
      const list = byDay.get(s.day) || [];
      if (!list.some((x) => x.start === s.start && x.end === s.end)) list.push(s);
      byDay.set(s.day, list);
    }
    for (const [day, list] of byDay) {
      columns[TIMETABLE_DAYS.indexOf(day)].push({
        block: { ...block, times: list.map((s) => timeRange(s.start, s.end)) },
        start: list[0].start,
        end: list[0].end,
        order,
      });
    }
  }

  for (const col of columns) {
    col.sort(
      (a, b) =>
        a.start.localeCompare(b.start) ||
        a.order - b.order ||
        a.end.localeCompare(b.end) ||
        a.block.title.localeCompare(b.block.title),
    );
  }

  let last = -1;
  columns.forEach((col, i) => {
    if (col.length) last = i;
  });
  return columns.slice(0, Math.max(MIN_COLUMNS, last + 1)).map((col) => col.map((x) => x.block));
}
