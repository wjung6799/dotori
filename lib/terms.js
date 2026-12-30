// Terms ("quarters") as the school names them: 'fall-2026', 'winter-2027'.
//
// The admin screens used to carry hand-typed lists of terms, and each one ran
// out at a different point: the report-card upload stopped at Summer 2026, so a
// Fall 2026 report could not be filed at all. The list here is worked out from
// today's date instead, so a new term appears on its own.
//
// No imports: client components use this, so it must not pull in anything
// server-only.

// Calendar order within one year; the year in a slug is the calendar year the
// term starts in, so 'fall-2026' is followed by 'winter-2027'.
const SEASONS = ['winter', 'spring', 'summer', 'fall'];

// The first term the site holds records for.
export const FIRST_TERM = 'fall-2025';

// Sort key that puts terms in calendar order: 'fall-2026' before 'winter-2027'.
export function termOrder(quarter) {
  const [season, year] = String(quarter || '').split('-');
  return Number(year || 0) * 10 + SEASONS.indexOf(season);
}

// 'winter-2027' → 'Winter 2027'. Derived from the slug so a term added later
// never reaches anyone as a raw slug.
export function termLabel(quarter) {
  if (!quarter) return '';
  const [season, year] = String(quarter).split('-');
  if (!year) return String(quarter);
  return season.charAt(0).toUpperCase() + season.slice(1) + ' ' + year;
}

export function nextTerm(quarter) {
  const [season, year] = String(quarter).split('-');
  const i = SEASONS.indexOf(season);
  return i === SEASONS.length - 1 ? `${SEASONS[0]}-${Number(year) + 1}` : `${SEASONS[i + 1]}-${year}`;
}

export function previousTerm(quarter) {
  const [season, year] = String(quarter).split('-');
  const i = SEASONS.indexOf(season);
  return i === 0 ? `${SEASONS[SEASONS.length - 1]}-${Number(year) - 1}` : `${SEASONS[i - 1]}-${year}`;
}

// The term a day falls in, by the school's calendar day in Pacific time, so the
// server and a browser elsewhere agree: Jan–Mar winter, Apr–Jun spring,
// Jul–Aug summer, Sep–Dec fall.
export function termOf(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year').value);
  const month = Number(parts.find((p) => p.type === 'month').value);
  const season = month <= 3 ? 'winter' : month <= 6 ? 'spring' : month <= 8 ? 'summer' : 'fall';
  return `${season}-${year}`;
}

// Every term from the first one through a year past the current one, oldest
// first: report cards need the past terms, classes need the coming ones.
export function termOptions(now = new Date()) {
  const last = [1, 2, 3, 4].reduce((q) => nextTerm(q), termOf(now));
  const list = [];
  for (let q = FIRST_TERM; termOrder(q) <= termOrder(last); q = nextTerm(q)) list.push(q);
  return list;
}
