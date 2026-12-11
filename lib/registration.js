import { fromZonedTime, formatInTimeZone } from 'date-fns-tz';
import { SITE_TIMEZONE } from '@/lib/slots';

// Registration periods: when a family may ask for a group-class seat in a term.
// Everything that turns the office's two dates into instants, or an instant
// into "open" / "closed", is here, so the request API, the admin screen and the
// family screen can never disagree about whether a term is open.
//
// The office thinks in calendar days at the school, so a period is two Pacific
// dates: it opens at 00:00 on the first and closes at the very end of the last.
// Clients get the days back as "YYYY-MM-DD" strings and display those, so a
// laptop in another time zone never shows the day before.

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

// A "YYYY-MM-DD" that names a real day, or null. "2027-02-30" matches the shape
// but rolls over to March in a Date, so the parts are checked on the way back.
function parseDay(s) {
  const m = YMD.exec(String(s ?? '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
    return null;
  }
  return m[0];
}

// Two "YYYY-MM-DD" days → { opensAt, closesAt } at Pacific start and end of day.
// Bad input → { error } with a sentence the admin screen can show as is, the
// same shape buildScheduleFields() in lib/slots.js uses.
export function windowFromDates(opensOn, closesOn) {
  const from = parseDay(opensOn);
  if (!from) return { error: 'Enter a real opening date.' };
  const to = parseDay(closesOn);
  if (!to) return { error: 'Enter a real closing date.' };
  // Same-length, zero-padded strings compare in date order.
  if (to < from) return { error: 'The closing date is before the opening date.' };
  return {
    opensAt: fromZonedTime(`${from}T00:00:00.000`, SITE_TIMEZONE),
    closesAt: fromZonedTime(`${to}T23:59:59.999`, SITE_TIMEZONE),
  };
}

// 'unset' (no period stored: closed), 'upcoming', 'open' or 'closed'.
export function registrationState(win, now = new Date()) {
  if (!win || !win.opensAt || !win.closesAt) return 'unset';
  const t = new Date(now).getTime();
  if (t < new Date(win.opensAt).getTime()) return 'upcoming';
  if (t > new Date(win.closesAt).getTime()) return 'closed';
  return 'open';
}

// What the APIs send. opensOn / closesOn are the Pacific days the office typed,
// for display and for prefilling the date inputs.
export function serializeWindow(quarter, win, now = new Date()) {
  const set = Boolean(win && win.opensAt && win.closesAt);
  return {
    quarter,
    state: registrationState(win, now),
    opensOn: set ? formatInTimeZone(win.opensAt, SITE_TIMEZONE, 'yyyy-MM-dd') : null,
    closesOn: set ? formatInTimeZone(win.closesAt, SITE_TIMEZONE, 'yyyy-MM-dd') : null,
    opensAt: set ? new Date(win.opensAt).toISOString() : null,
    closesAt: set ? new Date(win.closesAt).toISOString() : null,
  };
}

const SEASONS = ['winter', 'spring', 'summer', 'fall'];

// Sort key that puts terms in calendar order: 'fall-2026' before 'winter-2027'.
export function termOrder(quarter) {
  const [season, year] = String(quarter || '').split('-');
  return Number(year || 0) * 10 + SEASONS.indexOf(season);
}

// The term the school is selling now: the latest one whose registration has
// started, or null when none has.
export function currentTerm(windows, now = new Date()) {
  const started = windows.filter((w) => w.opensAt && new Date(w.opensAt) <= now).map((w) => w.quarter);
  return started.sort((a, b) => termOrder(b) - termOrder(a))[0] || null;
}

// 'winter-2027' → 'Winter 2027'. Derived from the slug so a term added later
// never reaches a family as a raw slug.
export function termLabel(quarter) {
  if (!quarter) return '';
  const [season, year] = String(quarter).split('-');
  if (!year) return String(quarter);
  return season.charAt(0).toUpperCase() + season.slice(1) + ' ' + year;
}

// "December 7", or "December 7, 2027" when that is not this year at the school.
function dayLabel(at, now) {
  const sameYear =
    formatInTimeZone(at, SITE_TIMEZONE, 'yyyy') === formatInTimeZone(now, SITE_TIMEZONE, 'yyyy');
  return formatInTimeZone(at, SITE_TIMEZONE, sameYear ? 'MMMM d' : 'MMMM d, yyyy');
}

// null while the term is open; otherwise the sentence the family is shown when
// the request is refused.
export function registrationRefusal(quarter, win, now = new Date()) {
  const state = registrationState(win, now);
  if (state === 'open') return null;
  const term = termLabel(quarter) || 'this term';
  if (state === 'upcoming') {
    return `Registration for ${term} opens on ${dayLabel(win.opensAt, now)}.`;
  }
  if (state === 'closed') {
    return `Registration for ${term} closed on ${dayLabel(win.closesAt, now)}. Contact the school if you still need a seat.`;
  }
  return `Registration for ${term} is not open yet.`;
}
