// The slots of the public literacy weekly schedule (app/(site)/programs/
// LiteracyClient.jsx). A Class doc with a matching scheduleKey feeds that
// slot's live "enrolled/capacity" count; keys are also used by the admin
// class form. Keep in sync with the WEEK data in LiteracyClient.
//
// This is the Fall Quarter 2026 sheet. K–1 Phonics and Writer's Workshop are
// not offered this quarter, so their keys are gone from the timetable — the
// course cards on the programs page still describe them, because the school
// still teaches them, just not in this term's grid.
//
// Each slot also spells out its cell (day, 24-hour start/end, level, grade
// badge, title) in the shape a Class now carries itself. Copying a term reads
// it, so a class that only has a scheduleKey arrives in the new term already
// placed on the catalog-driven timetable (see legacyPlacement below).
export const LITERACY_SLOTS = [
  { key: 'mon-core-acorn', label: 'Mon · Core Literacy (Acorn) K–1 · 4:30–5:50', day: 'mon', start: '16:30', end: '17:50', level: 'acorn', gradeBand: 'k1', title: 'Core Literacy (Acorn)' },
  { key: 'mon-book-sapling', label: 'Mon · Book Club (Sapling) Gr. 4–5 · 6:00–7:20', day: 'mon', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', title: 'Book Club (Sapling)' },
  { key: 'tue-core-sprout', label: 'Tue · Core Literacy (Sprout) Gr. 2–3 · 4:30–5:50', day: 'tue', start: '16:30', end: '17:50', level: 'sprout', gradeBand: 'g23', title: 'Core Literacy (Sprout)' },
  { key: 'tue-core-sapling', label: 'Tue · Core Literacy (Sapling) Gr. 4–5 · 6:00–7:20', day: 'tue', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', title: 'Core Literacy (Sapling)' },
  // No level: the Korean class takes its colour from its category instead.
  // The sheet prints a Korean title for it, so that comes along too.
  { key: 'wed-korean-lev3', label: 'Wed · Korean Phonics (Hangeul) Lev.3 K–1 · 2:30–3:50', day: 'wed', start: '14:30', end: '15:50', level: '', gradeBand: 'k1', title: 'Korean Phonics (Hangeul) Lev.3', titleKo: 'Korean Phonics (한글) Lev.3' },
  { key: 'wed-book-sprout', label: 'Wed · Book Club (Sprout) Gr. 2–3 · 4:00–5:20', day: 'wed', start: '16:00', end: '17:20', level: 'sprout', gradeBand: 'g23', title: 'Book Club (Sprout)' },
  { key: 'wed-book-sapling', label: 'Wed · Book Club (Sapling) Gr. 4–5 · 6:00–7:20', day: 'wed', start: '18:00', end: '19:20', level: 'sapling', gradeBand: 'g45', title: 'Book Club (Sapling)' },
  { key: 'thu-book-sprout', label: 'Thu · Book Club (Sprout) Gr. 2–3 · 4:30–5:50', day: 'thu', start: '16:30', end: '17:50', level: 'sprout', gradeBand: 'g23', title: 'Book Club (Sprout)' },
  { key: 'thu-core-oak', label: 'Thu · Core Literacy (Oak) Gr. 6–8 · 6:00–7:20', day: 'thu', start: '18:00', end: '19:20', level: 'oak', gradeBand: 'g68', title: 'Core Literacy (Oak)' },
  { key: 'fri-book-acorn', label: 'Fri · Book Club (Acorn) K–1 · 4:30–5:50', day: 'fri', start: '16:30', end: '17:50', level: 'acorn', gradeBand: 'k1', title: 'Book Club (Acorn)' },
  { key: 'fri-book-oak', label: 'Fri · Book Club (Oak) Gr. 6–8 · 6:00–7:20', day: 'fri', start: '18:00', end: '19:20', level: 'oak', gradeBand: 'g68', title: 'Book Club (Oak)' },
];

// A legacy scheduleKey → the timetable fields of a Class, or null when the key
// is not on the sheet. The 1:1 and semi-private cells have no key (they were
// never linked to a Class), so they are not here: place those by hand.
export function legacyPlacement(scheduleKey) {
  const s = LITERACY_SLOTS.find((x) => x.key === scheduleKey);
  if (!s) return null;
  return {
    scheduleSlots: [{ day: s.day, start: s.start, end: s.end }],
    level: s.level,
    gradeBand: s.gradeBand,
    scheduleTitle: s.title,
    scheduleTitleKo: s.titleKo || '',
  };
}
