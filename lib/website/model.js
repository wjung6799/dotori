// The public website: what a draft may hold, and how its addresses and links are written.
//
// Two shapes that never mix.
// - A draft is what the office edits. It refers to rows, columns and files by their ids, and keeps
//   what is not shown.
// - A public site is what visitors get. ./compile.js builds it from a draft and puts in only what is
//   meant to be seen, so there is nothing to hide later.
//
// Ported from the owner's websitebuilder project (Sites).

export const SITE_LANGUAGES = ['en', 'ko'];

/** Colors a design may add to its four main ones. Left out, each follows from those four. */
export const EXTRA_COLORS = {
  fade: 'Buttons fade to',
  middle: 'Background, halfway',
  end: 'Background, at the end',
  soft: 'Quiet text',
  card: 'Boxes',
  tint: 'Boxes for people and press',
  note: 'Highlighted boxes',
  edge: 'Edge of highlighted boxes',
  band: 'Wide bands',
  bandfade: 'Wide bands fade to',
  label: 'Small labels',
  head: 'Heads of tables',
};
/** Who runs the site, for search engines and maps. Not shown on the page. */
export const ORGANIZATION_KINDS = ['Organization', 'LocalBusiness', 'EducationalOrganization'];
/** Sept. 7–18, then Sept 21 – Dec 19, 2026, then June 22 – July 3, then November 4, 2026. */
export const DATE_STYLES = ['short', 'year', 'long', 'full'];
/** Where a value stands on an item, and how it looks. All but the first show the value without its name. */
export const FIELD_LOOKS = {
  plain: 'Name and value',
  before: 'Ahead of the title',
  badge: 'Badge above the title',
  beside: 'Beside the title',
  pill: 'Pill beside the title',
  title: 'Second line of the title',
  tag: 'Small capitals under the title',
  strong: 'Bold',
  line: 'Plain line',
  quiet: 'Small and quiet',
  meta: 'Row of small capitals',
  checks: 'Each line with a check mark',
  bullets: 'Each line with a dot',
  note: 'Colored note',
  good: 'Green',
  bad: 'Red',
  foot: 'At the bottom',
};

/** What a column of a table may hold. Photos show on a list, but not as words. */
export const COLUMN_TYPES = {
  text: 'Text',
  long: 'Long text',
  number: 'Number',
  date: 'Date',
  choice: 'Choice',
  switch: 'Yes or no',
  link: 'Link',
  photo: 'Photo',
  photos: 'Several photos',
};
export const isPhotoColumn = (column) => column.type === 'photo' || column.type === 'photos';

/** Where the answers of a form go. Every answer is also kept under Inquiries. */
export const FORM_KINDS = {
  message: 'Email to the office',
  waitlist: '1:1 waitlist',
  diagnostic: 'Free diagnostic request',
};
/** What an answer is, so that the office's emails and the waitlist can put it in its place. */
export const ANSWERS = {
  name: 'Parent or guardian',
  email: 'Email address',
  phone: 'Phone number',
  student: 'Student',
  grade: 'Student grade',
  subject: 'Academic area',
  track: 'Track',
  note: 'Note',
};
/** Answers without which a kind of form cannot do its work. */
export const NEEDED_ANSWERS = {
  message: ['name', 'email'],
  waitlist: ['student', 'grade', 'name', 'phone', 'email', 'subject'],
  diagnostic: ['name', 'email'],
};

export const FORM_FIELD_TYPES = [
  'text',
  'long',
  'email',
  'phone',
  'number',
  'date',
  'choice',
  'choices',
  'consent',
];

export const DEFAULT_THEME = {
  accent: '#1f5f8b',
  background: '#ffffff',
  panel: '#f3f5f7',
  ink: '#1b1f24',
  font: 'sans',
  headings: 'sans',
  corners: 'soft',
  header: 'bar',
  width: 'normal',
};

// ---------------------------------------------------------------------------------------------
// Addresses

/** First parts of addresses that belong to the rest of the app. No page of the website may take one. */
const RESERVED = new Set([
  'admin',
  'api',
  'assets',
  'checkout',
  'cms',
  'cms-api',
  'dashboard',
  'docs',
  'favicon.ico',
  'forgot-password',
  'login',
  'mcp',
  'oauth',
  'order-confirmation',
  'order-status',
  'profile',
  'reset-password',
  'robots.txt',
  'schedule',
  'signup',
  'sitemap.xml',
  'tutor',
  'uploads',
  'website',
  '_next',
  '_vercel',
  '.well-known',
]);

/** Whether an address belongs to the rest of the app: logins, the console, the shop's checkout. */
export const isAppPath = (path) => RESERVED.has(path.split('/')[1]?.toLowerCase());

/** Readable in any language: letters and digits of every script, with single hyphens between words. */
export function slugify(text, fallback = 'item') {
  const slug = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return slug || fallback;
}

/** Turns what someone typed into an address, or says why it cannot be one. */
export function cleanPath(input) {
  const parts = input.normalize('NFC').trim().split('/').filter(Boolean);
  if (!parts.length) return '/';
  if (parts.length > 4) throw new Error('Use at most four parts in an address.');
  const clean = parts.map((part) => slugify(part, ''));
  if (clean.some((part) => !part))
    throw new Error(`"${input}" cannot be used as an address. Use letters, digits and hyphens.`);
  if (RESERVED.has(parts[0].toLowerCase()) || RESERVED.has(clean[0]))
    throw new Error(`Addresses cannot start with "${parts[0]}".`);
  return `/${clean.join('/')}`;
}

export const entryPath = (list, slug) => `${list.path}/${slug}`;

/** An address as it is written in a link: Korean and other letters are percent-encoded. */
export const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

export const pageLink = (pageId) => `page:${pageId}`;
export const linkedPage = (link) => (link.startsWith('page:') ? link.slice(5) : null);
export const linkedFile = (link) => (link.startsWith('file:') ? link.slice(5) : null);

/** Photos and documents: what somebody uploaded, or what came with the website. */
export const isFileId = (value) => typeof value === 'string' && /^([a-f\d]{24}|built-in-[\w-]+)$/.test(value);
