// Apply the Winter 2027 class sheet to the database: the term's 16 group
// classes (tuition, class sizes, the schedule invoices print) and where each
// sits on the public weekly timetable. Twin sections are lettered A and B in
// the class name itself, which is what families, the office, invoices and
// instructors all see. Optionally the term's registration
// period, and pointing the public Programs timetable at the term.
//
// Dry run (the default; prints every change, writes nothing):
//   node --env-file=<env file> scripts/winter-2027-sheet.mjs
// Apply (name the database you mean; it must be the one the URI connects to):
//   node --env-file=<env file> scripts/winter-2027-sheet.mjs --apply --db <name>
//
// Options, all off unless given (a dry run shows what each would do):
//   --retire-others            winter-2027 classes not on the sheet are set
//                              active:false. Without it they are listed and
//                              left alone. Nothing is ever deleted.
//   --registration A:B         registration period for winter-2027, two
//                              YYYY-MM-DD Pacific dates (opens A, closes B).
//   --public                   the public Programs timetable shows winter-2027,
//                              with the line under its heading set below.
//   --show-timetable           take down the "Coming soon" card, so the public
//                              timetable shows.
//
// .env.local points at PRODUCTION. --apply refuses unless --db names the
// database the URI actually connects to, so the operator has to say which one.
//
// Classes are matched on (quarter 'winter-2027', name). An update sets only the
// sheet's fields; enrollments are separate documents and are never touched,
// and an existing class keeps its manualEnrolled, active flag, online fee and
// everything else. Idempotent: a second --apply reports everything unchanged.
//
// A row's `was` is the name its class had on the first Winter sheet (December
// 3): that class is renamed in place rather than replaced, so its id survives.
// DROPPED lists first-sheet classes with no row any more; they are set
// active:false. A class with a student or a waiting request is never moved to
// another time, turned into another program or dropped: the run stops before
// writing anything.
import { registerHooks } from 'node:module';
import mongoose from 'mongoose';
import Class from '../lib/models/Class.js';
import Enrollment from '../lib/models/Enrollment.js';
import EnrollmentRequest from '../lib/models/EnrollmentRequest.js';
import RegistrationWindow from '../lib/models/RegistrationWindow.js';
import SiteSetting from '../lib/models/SiteSetting.js';
import { programOfClass } from '../lib/feedbackClassify.js';
import { DAY_SHORT, cleanTimetableFields, clockLabel, timeRange } from '../lib/timetable.js';

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

const uri = process.env.MONGODB_URI;
if (!uri) fail('MONGODB_URI is not set. Run with: node --env-file=<env file> scripts/winter-2027-sheet.mjs');

// lib/registration.js and lib/publicSchedule.js import '@/lib/...', a tsconfig
// path bare node knows nothing about; teach the resolver the one rule it needs
// (the same hook scripts/session-kind-doctor.mjs uses).
const ROOT = new URL('..', import.meta.url).href.replace(/\/$/, '');
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith('@/')) return next(specifier, context);
    const rest = specifier.slice(2);
    return next(`${ROOT}/${/\.[a-z]+$/.test(rest) ? rest : `${rest}.js`}`, context);
  },
});
const { windowFromDates, serializeWindow } = await import('../lib/registration.js');
const { PUBLIC_SCHEDULE_KEY, PUBLIC_SCHEDULE_NOTE_KEY, PUBLIC_SCHEDULE_NOTE_KO_KEY, PUBLIC_SCHEDULE_HIDDEN_KEY } =
  await import('../lib/publicSchedule.js');

const QUARTER = 'winter-2027';
const WRITER = 'scripts/winter-2027-sheet.mjs';
const PUBLIC_NOTE = 'Classes begin Monday, January 4 · 12-week quarter · Group classes are 80 minutes';
const PUBLIC_NOTE_KO = '1월 4일(월) 개강 · 12주 학기 · 그룹 수업 80분';

// ── Flags ────────────────────────────────────────────────────────────
// Strict: a misspelt flag stops the run rather than being silently ignored.
const USAGE =
  'Usage: node --env-file=<env file> scripts/winter-2027-sheet.mjs [--apply --db <name>] [--retire-others] [--registration YYYY-MM-DD:YYYY-MM-DD] [--public] [--show-timetable]';
const opts = { apply: false, db: null, retireOthers: false, registration: null, public: false, showTimetable: false };
{
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s);
    const value = () => {
      const v = inline ?? args[++i];
      if (!v || v.startsWith('--')) fail(`${flag} needs a value.\n${USAGE}`);
      return v;
    };
    if (flag === '--apply' && inline === undefined) opts.apply = true;
    else if (flag === '--retire-others' && inline === undefined) opts.retireOthers = true;
    else if (flag === '--public' && inline === undefined) opts.public = true;
    else if (flag === '--show-timetable' && inline === undefined) opts.showTimetable = true;
    else if (flag === '--db') opts.db = value();
    else if (flag === '--registration') opts.registration = value();
    else fail(`Unknown option "${args[i]}".\n${USAGE}`);
  }
}
if (opts.apply && !opts.db) {
  fail('--apply needs --db <name>: the database you mean to change. The run is refused unless it matches the one the URI connects to.');
}

let registration = null;
if (opts.registration) {
  const [opensOn, closesOn, extra] = opts.registration.split(':');
  const win = extra === undefined ? windowFromDates(opensOn, closesOn) : { error: 'Give exactly two dates.' };
  if (win.error) fail(`--registration ${opts.registration}: ${win.error} Expected YYYY-MM-DD:YYYY-MM-DD (Pacific).`);
  registration = { opensOn, closesOn, ...win };
}

// ── The sheet ────────────────────────────────────────────────────────
// Prices, to revisit before applying:
//   Core Literacy and Book Club: $895, the Fall 2026 price. Not separately
//     confirmed for Winter 2027.
//   Vocabulary and Korean Phonics: $695 + $30 materials (owner; provisional
//     for Vocabulary).
//   Math Essentials: $895, 5 students (owner, December 10).
const CORE = { price: 895, materialsFee: 0 };
const BOOK_CLUB = { price: 895, materialsFee: 0 };
const VOCABULARY = { price: 695, materialsFee: 30 };
const KOREAN = { price: 695, materialsFee: 30 };
const MATH = { price: 895, materialsFee: 0 };

// In the owner's order (the December 10 sheet). Where two classes start
// together on a day that order is the timetable's, via scheduleOrder below. No
// 1:1 or Saturday entries: those are off the public timetable this term. Korean
// titles blank (they fall back to the English) except the Korean class. Math
// Essentials has no grade badge, since no badge says Gr. 3–5; its note does.
const SHEET = [
  { name: 'Book Club A (Acorn) - Mon',            category: 'reading', day: 'mon', start: '16:30', end: '17:50', level: 'acorn',   gradeBand: 'k1',  capacity: 4, ...BOOK_CLUB,  title: 'Book Club A (Acorn)', was: 'Core Literacy (Acorn) - Mon' },
  { name: 'Book Club A (Sapling) - Mon',          category: 'reading', day: 'mon', start: '16:30', end: '17:50', level: 'sapling', gradeBand: 'g45', capacity: 5, ...BOOK_CLUB,  title: 'Book Club A (Sapling)', isNew: true, was: 'Book Club (Sapling) - Mon 4:30' },
  { name: 'Book Club B (Sapling) - Mon',          category: 'reading', day: 'mon', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', capacity: 5, ...BOOK_CLUB,  title: 'Book Club B (Sapling)', was: 'Book Club (Sapling) - Mon 6:00' },
  { name: 'Core Literacy (Sprout) - Tue',         category: 'reading', day: 'tue', start: '16:30', end: '17:50', level: 'sprout',  gradeBand: 'g23', capacity: 5, ...CORE,       title: 'Core Literacy (Sprout)' },
  {
    name: 'Math Essentials - Tue', category: 'math', day: 'tue', start: '16:30', end: '17:50', level: '', gradeBand: '', capacity: 5, ...MATH, title: 'Math Essentials', isNew: true,
    note: 'Advanced Gr. 3 – Gr. 5', noteKo: '심화 3학년–5학년',
    description:
      'For advanced 3rd graders through 5th graders. Students should already know the four basic operations: addition, subtraction, multiplication, and division.',
  },
  { name: 'Core Literacy A (Sapling) - Tue',      category: 'reading', day: 'tue', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', capacity: 5, ...CORE,       title: 'Core Literacy A (Sapling)', was: 'Core Literacy (Sapling) - Tue' },
  { name: 'Vocabulary (Sprout) - Tue',            category: 'reading', day: 'tue', start: '18:00', end: '19:20', level: 'sprout',  gradeBand: 'g23', capacity: 5, ...VOCABULARY, title: 'Vocabulary (Sprout)', isNew: true, was: 'Vocabulary (Sprout) - Mon' },
  { name: 'Korean Phonics (Hangeul) Lev.1 - Wed', category: 'korean',  day: 'wed', start: '14:30', end: '15:50', level: '',        gradeBand: 'k1',  capacity: 4, ...KOREAN,     title: 'Korean Phonics (Hangeul) Lev.1', titleKo: 'Korean Phonics (한글) Lev.1', isNew: true },
  { name: 'Book Club A (Sprout) - Wed',           category: 'reading', day: 'wed', start: '16:30', end: '17:50', level: 'sprout',  gradeBand: 'g23', capacity: 5, ...BOOK_CLUB,  title: 'Book Club A (Sprout)', was: 'Book Club (Sprout) - Thu 6:00' },
  { name: 'Vocabulary (Sprout) - Wed',            category: 'reading', day: 'wed', start: '16:30', end: '17:50', level: 'sprout',  gradeBand: 'g23', capacity: 5, ...VOCABULARY, title: 'Vocabulary (Sprout)', isNew: true },
  { name: 'Core Literacy B (Sapling) - Wed',      category: 'reading', day: 'wed', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', capacity: 5, ...CORE,       title: 'Core Literacy B (Sapling)', was: 'Core Literacy (Sapling) - Wed' },
  { name: 'Vocabulary (Sapling) - Wed',           category: 'reading', day: 'wed', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', capacity: 5, ...VOCABULARY, title: 'Vocabulary (Sapling)', isNew: true, was: 'Vocabulary (Sapling) - Thu' },
  { name: 'Book Club B (Sprout) - Thu',           category: 'reading', day: 'thu', start: '16:30', end: '17:50', level: 'sprout',  gradeBand: 'g23', capacity: 5, ...BOOK_CLUB,  title: 'Book Club B (Sprout)', was: 'Book Club (Sprout) - Thu 4:30' },
  { name: 'Core Literacy (Oak) - Thu',            category: 'reading', day: 'thu', start: '18:00', end: '19:20', level: 'oak',     gradeBand: 'g68', capacity: 5, ...CORE,       title: 'Core Literacy (Oak)' },
  { name: 'Book Club B (Acorn) - Fri',            category: 'reading', day: 'fri', start: '16:30', end: '17:50', level: 'acorn',   gradeBand: 'k1',  capacity: 4, ...BOOK_CLUB,  title: 'Book Club B (Acorn)', was: 'Book Club (Acorn) - Fri' },
  { name: 'Book Club (Oak) - Fri',                category: 'reading', day: 'fri', start: '18:00', end: '19:20', level: 'oak',     gradeBand: 'g68', capacity: 5, ...BOOK_CLUB,  title: 'Book Club (Oak)' },
];

// On the first Winter sheet, off this one.
const DROPPED = ['Core Literacy (Sprout) - Wed'];

const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

// Each row → the exact Class fields this script owns, checked by the same
// validation the class API uses, so the sheet can't store what the admin
// screen would refuse.
const seenAt = new Map();
const WANT = SHEET.map((r) => {
  if (minutes(r.end) - minutes(r.start) !== 80) fail(`Sheet error: ${r.name} is not 80 minutes.`);
  // Position among the classes that start with it on that day, in sheet order.
  const at = `${r.day} ${r.start}`;
  const scheduleOrder = seenAt.get(at) ?? 0;
  seenAt.set(at, scheduleOrder + 1);

  const cleaned = cleanTimetableFields({
    scheduleSlots: [{ day: r.day, start: r.start, end: r.end }],
    level: r.level,
    gradeBand: r.gradeBand,
    scheduleTitle: r.title,
    scheduleTitleKo: r.titleKo || '',
    scheduleNote: r.note || '',
    scheduleNoteKo: r.noteKo || '',
    scheduleNew: r.isNew === true,
    scheduleOrder,
  });
  if (cleaned.error) fail(`Sheet error: ${r.name}: ${cleaned.error}`);
  return {
    name: r.name,
    was: r.was || null,
    fields: {
      category: r.category,
      // The free-text schedule invoices and the portal print, in the existing
      // style: 'Mon 4:30-5:50'.
      schedule: `${DAY_SHORT[r.day]} ${clockLabel(r.start)}-${clockLabel(r.end)}`,
      price: r.price,
      materialsFee: r.materialsFee,
      capacity: r.capacity,
      // Only a row that has one; the office's own descriptions are left alone.
      ...(r.description ? { description: r.description } : {}),
      ...cleaned.fields,
    },
  };
});
if (new Set(WANT.map((w) => w.name)).size !== WANT.length) fail('Sheet error: two rows share a name.');

// What a stored class holds for one of the fields above, normalised so a
// field the document predates compares as its schema default.
function current(doc, key) {
  const v = doc[key];
  switch (key) {
    case 'scheduleSlots':
      return (v || []).map(({ day, start, end }) => ({ day, start, end }));
    case 'description':
      return v || '';
    case 'scheduleNew':
      return v === true;
    case 'scheduleOrder':
      return Number(v) || 0;
    case 'materialsFee':
      return Number(v) || 0;
    case 'price':
    case 'capacity':
      return v ?? null;
    default:
      return v ?? '';
  }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (key, v) =>
  key === 'scheduleSlots'
    ? v.map((s) => `${DAY_SHORT[s.day] || s.day} ${timeRange(s.start, s.end)}`).join(', ') || 'none'
    : typeof v === 'string'
      ? `"${v}"`
      : String(v);

// Never echo the URI or its credentials: driver errors can quote parts of it.
const SECRETS = (() => {
  const userinfo = /^mongodb(?:\+srv)?:\/\/([^@/]+)@/.exec(uri)?.[1] || '';
  const password = userinfo.includes(':') ? userinfo.slice(userinfo.indexOf(':') + 1) : '';
  const decode = (s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  return [uri, userinfo, decode(userinfo), password, decode(password)].filter(Boolean).sort((a, b) => b.length - a.length);
})();
function redact(text) {
  let s = String(text ?? '');
  for (const secret of SECRETS) s = s.split(secret).join('***');
  return s;
}

// ── Run ──────────────────────────────────────────────────────────────
const lines = [];
const log = (line) => lines.push(line);
const tally = { created: 0, updated: 0, unchanged: 0, notOnSheet: 0, retired: 0 };

try {
  await mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 15000 });
} catch (err) {
  fail(`Could not connect to MongoDB (${err?.name || 'Error'}): ${redact(err?.message)}`);
}

const { host, name: dbName } = mongoose.connection;
console.log(`\nWinter 2027 sheet · ${opts.apply ? 'APPLYING' : 'DRY RUN'}`);
console.log(`  Connected to host ${host}, database "${dbName}"`);
console.log(
  `  Options: --retire-others ${opts.retireOthers ? 'on' : 'off'} · --registration ${opts.registration || 'off'} · --public ${opts.public ? 'on' : 'off'} · --show-timetable ${opts.showTimetable ? 'on' : 'off'}`,
);

if (opts.db && opts.db !== dbName) {
  if (opts.apply) {
    await mongoose.disconnect();
    fail(`\nRefused: --db "${opts.db}" does not match the connected database "${dbName}". Nothing was written.`, 2);
  }
  console.log(`  Note: --db "${opts.db}" is not the connected database; --apply with it would be refused.`);
}

try {
  // ── Classes ──────────────────────────────────────────────────────
  const existing = await Class.find({ quarter: QUARTER }).lean();
  const byName = new Map();
  for (const c of existing) byName.set(c.name, [...(byName.get(c.name) || []), c]);

  // Two stored classes with one sheet name: the key is ambiguous, so stop
  // before writing anything rather than guess which one the sheet means.
  const ambiguous = WANT.filter((w) => (byName.get(w.name) || []).length > 1);
  if (ambiguous.length) {
    for (const w of ambiguous) console.error(`  ! ${byName.get(w.name).length} classes in ${QUARTER} are named "${w.name}".`);
    throw new Error('Duplicate class names in the term; merge or rename them first. Nothing was written.');
  }

  // Each row's stored class: by its name, else by the name it had before.
  const storedFor = (w) => (byName.get(w.name) || (w.was && byName.get(w.was)) || [])[0] || null;
  const dropped = existing.filter((c) => DROPPED.includes(c.name) && c.active !== false);

  // Moving, changing or dropping a class someone already holds or has asked for
  // is the office's call to make with the family, never this script's.
  const moving = WANT.map((w) => [storedFor(w), w]).filter(
    ([cls, w]) =>
      cls &&
      (!same(current(cls, 'scheduleSlots'), w.fields.scheduleSlots) || programOfClass(cls.name) !== programOfClass(w.name)),
  );
  const held = [];
  for (const cls of [...moving.map(([c]) => c), ...dropped]) {
    const seats = await Enrollment.countDocuments({ classId: cls._id, paymentStatus: { $ne: 'refunded' } });
    const asks = await EnrollmentRequest.countDocuments({ classId: cls._id, status: 'pending' });
    if (seats || asks) held.push(`${cls.name}: ${seats} enrolled, ${asks} waiting`);
  }
  if (held.length) {
    throw new Error(`These classes would change time or program, or close, but have students. Nothing was written.\n    ${held.join('\n    ')}`);
  }

  log('Classes');
  for (const w of WANT) {
    const cls = storedFor(w);
    if (!cls) {
      tally.created++;
      log(`  + CREATE  ${w.name} · ${w.fields.schedule} · ${w.fields.capacity} max · $${w.fields.price}${w.fields.materialsFee ? ` + $${w.fields.materialsFee} materials` : ''}${w.fields.scheduleNew ? ' · New' : ''}`);
      if (opts.apply) {
        await Class.create({ name: w.name, quarter: QUARTER, ...w.fields, active: true, manualEnrolled: null });
      }
      continue;
    }

    const changed = {};
    const diff = [];
    if (cls.name !== w.name) {
      changed.name = w.name;
      diff.push(`renamed from "${cls.name}"`);
    }
    for (const [key, want] of Object.entries(w.fields)) {
      const have = current(cls, key);
      if (same(have, want)) continue;
      changed[key] = want;
      diff.push(`${key} ${show(key, have)} → ${show(key, want)}`);
    }
    // Listed, not changed: whether a class is shown is the office's call.
    const hidden = cls.active === false ? ' (hidden: active is false; left as is)' : '';
    if (!diff.length) {
      tally.unchanged++;
      log(`  = SAME    ${w.name}${hidden}`);
      continue;
    }
    tally.updated++;
    log(`  ~ UPDATE  ${w.name}: ${diff.join(', ')}${hidden}`);
    if (opts.apply) await Class.updateOne({ _id: cls._id }, { $set: changed }, { runValidators: true });
  }

  // Not on the sheet: listed; retired only when asked; never deleted (their
  // enrollments, invoices and reports still point at them).
  const onSheet = new Set(WANT.map((w) => storedFor(w)).filter(Boolean).map((c) => String(c._id)));
  for (const cls of existing) {
    if (onSheet.has(String(cls._id))) continue;
    if (dropped.includes(cls)) {
      tally.retired++;
      log(`  - DROP  ${cls.name} (${cls.schedule}): active true → false`);
      if (opts.apply) await Class.updateOne({ _id: cls._id }, { $set: { active: false } });
      continue;
    }
    tally.notOnSheet++;
    const what = `${cls.name} (${cls.schedule || 'no schedule'})`;
    if (cls.active === false) {
      log(`  ? NOT ON SHEET  ${what}, already hidden; left as is`);
    } else if (opts.retireOthers) {
      tally.retired++;
      log(`  - RETIRE  ${what}: active true → false`);
      if (opts.apply) await Class.updateOne({ _id: cls._id }, { $set: { active: false } });
    } else {
      log(`  ? NOT ON SHEET  ${what}, active; left as is (--retire-others hides it)`);
    }
  }

  // ── Registration period ──────────────────────────────────────────
  log('');
  if (!registration) {
    log('Registration period: not requested (--registration A:B)');
  } else {
    const win = await RegistrationWindow.findOne({ quarter: QUARTER }).lean();
    const was = win ? serializeWindow(QUARTER, win) : null;
    const want = `${registration.opensOn} → ${registration.closesOn} (Pacific)`;
    if (
      win &&
      new Date(win.opensAt).getTime() === registration.opensAt.getTime() &&
      new Date(win.closesAt).getTime() === registration.closesAt.getTime()
    ) {
      log(`Registration period: unchanged, ${want}`);
    } else {
      log(`Registration period: ${was ? `${was.opensOn} → ${was.closesOn}` : 'not set'} → ${want}`);
      if (opts.apply) {
        await RegistrationWindow.findOneAndUpdate(
          { quarter: QUARTER },
          { $set: { opensAt: registration.opensAt, closesAt: registration.closesAt, updatedBy: WRITER, updatedAt: new Date() } },
          { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
        );
      }
    }
  }

  // ── Public timetable ─────────────────────────────────────────────
  log('');
  if (!opts.public) {
    log('Public timetable: not requested (--public)');
  } else {
    const wanted = [
      [PUBLIC_SCHEDULE_KEY, QUARTER, 'term'],
      [PUBLIC_SCHEDULE_NOTE_KEY, PUBLIC_NOTE, 'line under the heading'],
      [PUBLIC_SCHEDULE_NOTE_KO_KEY, PUBLIC_NOTE_KO, 'Korean line'],
    ];
    const rows = await SiteSetting.find({ _id: { $in: wanted.map(([k]) => k) } }).lean();
    for (const [key, value, label] of wanted) {
      const have = rows.find((r) => r._id === key)?.value ?? null;
      if (have === value) {
        log(`Public timetable ${label}: unchanged, "${value}"`);
        continue;
      }
      log(`Public timetable ${label}: ${have === null ? 'not set' : `"${have}"`} → "${value}"`);
      if (opts.apply) {
        await SiteSetting.findByIdAndUpdate(
          key,
          { $set: { value, updatedBy: WRITER, updatedAt: new Date() } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
      }
    }
  }

  if (opts.showTimetable) {
    const row = await SiteSetting.findById(PUBLIC_SCHEDULE_HIDDEN_KEY).lean();
    if (row?.value === true) {
      log('Public timetable "Coming soon" card: up → taken down');
      if (opts.apply) {
        await SiteSetting.updateOne(
          { _id: PUBLIC_SCHEDULE_HIDDEN_KEY },
          { $set: { value: false, updatedBy: WRITER, updatedAt: new Date() } },
        );
      }
    } else {
      log('Public timetable "Coming soon" card: already down');
    }
  }
} catch (err) {
  for (const line of lines) console.log(line);
  await mongoose.disconnect().catch(() => {});
  fail(`\nStopped (${err?.name || 'Error'}): ${redact(err?.message)}`);
}

// ── Report ───────────────────────────────────────────────────────────
console.log('');
for (const line of lines) console.log(line);
console.log(
  `\nSummary: ${tally.created} created · ${tally.updated} updated · ${tally.unchanged} unchanged · ${tally.retired} hidden · ${tally.notOnSheet} others not on sheet`,
);
if (!opts.apply) console.log('Dry run: nothing was written. Re-run with --apply --db <name> to make these changes.');
console.log('');

await mongoose.disconnect();
