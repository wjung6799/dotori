import { markdownToInline } from '../workspace/inline.js';

const HEADING = /^(#{1,4})\s+(.+)$/;
const BULLET = /^\s*[-*]\s+(.+)$/;
const NUMBER = /^\s*\d{1,3}[.)]\s+(.+)$/;
const QUOTE = /^>\s?(.*)$/;
/** "- [x] words" is a line with a check mark in front. */
const CHECK = /^\[[xX]\]\s+/;

export function parseText(source) {
  const out = [];
  let open = null;
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) {
      open = null;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      // The page title is the only first-level heading.
      out.push({
        type: 'heading',
        level: heading[1].length <= 2 ? 2 : 3,
        content: markdownToInline(heading[2]),
      });
      open = null;
      continue;
    }
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    if (bullet || number) {
      const ordered = !bullet;
      const words = (bullet ?? number)[1];
      const checks = !ordered && CHECK.test(words);
      if (open?.type !== 'list' || open.ordered !== ordered || !!open.checks !== checks)
        out.push((open = { type: 'list', ordered, ...(checks ? { checks } : {}), items: [] }));
      open.items.push(markdownToInline(checks ? words.replace(CHECK, '') : words));
      continue;
    }
    const quote = QUOTE.exec(line);
    const type = quote ? 'quote' : 'paragraph';
    if (open?.type !== type) out.push((open = { type, lines: [] }));
    open.lines.push(markdownToInline(quote ? quote[1] : line));
  }
  return out;
}

/** Changes or drops the targets of links and keeps their words. */
export function mapLinks(source, map) {
  return source.replace(/(!?)\[((?:\\.|[^\]\\])*)\]\(([^)\s]*)\)/g, (_, image, label, target) => {
    const next = image ? null : map(target);
    return next === null ? label : `[${label}](${next.replaceAll('(', '%28').replaceAll(')', '%29')})`;
  });
}

const MONTHS = [
  'Jan.',
  'Feb.',
  'Mar.',
  'Apr.',
  'May',
  'Jun.',
  'Jul.',
  'Aug.',
  'Sept.',
  'Oct.',
  'Nov.',
  'Dec.',
];

/**
 * One day or a stretch of days, in one of a few ways of writing them: short months with or without the
 * year, or whole names with or without it. Languages without short months write their usual one.
 */
export function dateWords(start, end, style, locale) {
  const [from, to] = [start.slice(0, 10), (end ?? start).slice(0, 10)];
  const [a, b] = [from, to].map((day) => new Date(`${day}T00:00:00Z`));
  const write = (date, options) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
  const english = locale.startsWith('en');
  const dated = style === 'year' || style === 'full';
  const month = (date) =>
    style === 'long' || style === 'full'
      ? write(date, { month: 'long' })
      : style === 'short'
        ? MONTHS[date.getUTCMonth()]
        : MONTHS[date.getUTCMonth()].replace('.', '');
  const day = (date, other) =>
    english
      ? `${other && month(other) === month(date) && style === 'short' ? '' : `${month(date)} `}${date.getUTCDate()}`
      : write(date, { month: 'long', day: 'numeric' });
  const years = a.getUTCFullYear() === b.getUTCFullYear();
  const year = (date) => (dated && english ? `, ${date.getUTCFullYear()}` : '');
  const lead = (date) => (dated && !english ? `${write(date, { year: 'numeric' })} ` : '');
  if (from === to) return `${lead(a)}${day(a)}${year(a)}`;
  const dash = style === 'short' ? '–' : ' – ';
  return `${lead(a)}${day(a)}${years ? '' : year(a)}${dash}${years ? '' : lead(b)}${day(b, years ? a : undefined)}${year(b)}`;
}

/** The words alone, for descriptions in search results. */
export function plainText(source, max = 160) {
  const text = mapLinks(source, () => null)
    .replace(/^\s*(?:[-*]\s+(?:\[[xX]\]\s+)?|(?:#{1,4}|>|\d{1,3}[.)])\s+)/gm, '')
    .replace(/[*~`]+|<\/?u>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
