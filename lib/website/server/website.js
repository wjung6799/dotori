// The draft of the public website: reading it, changing it, and going back to how it was.
//
// Nothing here reaches visitors. That takes a person who looks at a release and publishes it; see
// ./publish.js. Every function that changes something takes the actor first, as in
// lib/workspace/notes.js: { userId, name, via: 'web' | 'mcp', with }.
import dbConnect from '@/lib/db';
import Website from '@/lib/models/Website';
import WebsiteInquiry from '@/lib/models/WebsiteInquiry';
import WebsiteRelease from '@/lib/models/WebsiteRelease';
import WebsiteVersion from '@/lib/models/WebsiteVersion';
import { canonicalJson } from '@/lib/workspace/canonical';
import { forbiddenToAi, WorkspaceError } from '@/lib/workspace/errors';
import { compileSite } from '../compile.js';
import { overlapOf } from '../conflict.js';
import { diffSites } from '../diff.js';
import { applyOperations, filesOf } from '../draft.js';
import { siteOperations } from '../operations.js';
import { adoptFiles, filesById } from './files.js';
import { seedDraft } from './seed.js';

const KEEP_VERSIONS = 60;
const MINUTE = 60_000;

/** Anything visitors notice is decided by a person in the console. */
export const onlyPeople = (actor, what) => {
  if (actor.via !== 'web') throw forbiddenToAi(`${what}, in Dotori under Website`);
};

/** The one website. The first time somebody opens it, it starts with the pages the school had before. */
export async function loadWebsite() {
  await dbConnect();
  const found = await Website.findById('website').lean();
  if (found) return found;
  const draft = seedDraft();
  try {
    await WebsiteVersion.updateOne(
      { version: 1 },
      { $setOnInsert: { draft, touched: ['*'], summary: 'The website as it was before', by: 'Dotori' } },
      { upsert: true },
    );
    await Website.create({ _id: 'website', draft, version: 1 });
  } catch (error) {
    // Somebody else opened it at the same moment.
    if (error?.code !== 11000) throw error;
  }
  return Website.findById('website').lean();
}

/** The release visitors have, or would have if the website were switched on. */
export const liveRelease = (site) =>
  site.liveId ? WebsiteRelease.findById(site.liveId).lean() : Promise.resolve(null);

/** What a draft would look like to visitors: { content, problems }. */
export const compileDraft = async (draft, live = null) =>
  compileSite(draft, { files: await filesById(filesOf(draft)), live: live?.content ?? null });

// ── Reading ─────────────────────────────────────────────────────────────────

const releaseInfo = (r) =>
  r && { id: String(r._id), number: r.number, at: r.publishedAt ?? r.at, by: r.publishedBy || r.by };

export async function getWebsite() {
  const site = await loadWebsite();
  const live = await liveRelease(site);
  const { content, problems } = await compileDraft(site.draft, live);
  const files = await filesById(filesOf(site.draft));
  const waiting = await WebsiteRelease.findOne({ publishedAt: null })
    .select('-content -draft')
    .sort({ number: -1 })
    .lean();
  return {
    version: site.version,
    draft: site.draft,
    on: site.on,
    live: releaseInfo(live),
    waiting: waiting && {
      ...releaseInfo(waiting),
      with: waiting.with,
      current: waiting.draftVersion === site.version,
    },
    changes: diffSites(live?.content ?? null, content).length,
    problems,
    files: Object.fromEntries(files),
    /** Rows with a page of their own: { [list id]: [{ row, path, title }] }. */
    entries: Object.fromEntries(
      content.lists.map((l) => [l.id, l.entries.map((e) => ({ row: e.key, slug: e.slug, title: e.title }))]),
    ),
    updatedBy: site.updatedByName,
    updatedAt: site.updatedAt,
  };
}

/** The draft beside what is live: what visitors would notice if it were published now. */
export async function compareDraft() {
  const site = await loadWebsite();
  const live = await liveRelease(site);
  const { content, problems } = await compileDraft(site.draft, live);
  return {
    version: site.version,
    live: releaseInfo(live),
    changes: diffSites(live?.content ?? null, content),
    problems,
  };
}

// ── Changing ────────────────────────────────────────────────────────────────

const conflict = (current, changed) =>
  new WorkspaceError(
    'version_conflict',
    `The draft of the website is at version ${current.version} now. Look at it again before you go on.`,
    { version: current.version, updated_by: current.updatedByName, ...(changed ? { changed } : {}) },
  );

/** Quick changes by one person to the same things become one entry in the history. */
async function remember(actor, { version, draft, touched, summary }) {
  const at = new Date();
  if (actor.via === 'web' && !touched.includes('*')) {
    const last = await WebsiteVersion.findOne({ version: { $lt: version } })
      .sort({ version: -1 })
      .select('-draft')
      .lean();
    if (
      last?.via === 'web' &&
      last.version > 1 &&
      String(last.userId) === String(actor.userId) &&
      at - last.at < 3 * MINUTE &&
      canonicalJson(last.touched) === canonicalJson(touched)
    ) {
      await WebsiteVersion.updateOne({ _id: last._id }, { $set: { version, draft, at } });
      return;
    }
  }
  await WebsiteVersion.create({
    version,
    draft,
    touched,
    summary,
    by: actor.name,
    userId: actor.userId,
    via: actor.via,
    with: actor.with || '',
    at,
  });
  // How the website was before anybody touched it is always kept.
  const old = await WebsiteVersion.find({ version: { $gt: 1 } })
    .sort({ version: -1 })
    .skip(KEEP_VERSIONS)
    .select('_id')
    .lean();
  if (old.length) await WebsiteVersion.deleteMany({ _id: { $in: old.map((v) => v._id) } });
}

/** Puts a new draft in place of the version that was read. Somebody else may have been quicker. */
async function write(actor, site, draft, touched, summary) {
  const next = await Website.findOneAndUpdate(
    { _id: 'website', version: site.version },
    { $set: { draft, updatedByName: actor.name, updatedAt: new Date() }, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (!next) return null;
  await remember(actor, { version: next.version, draft, touched, summary });
  return next;
}

async function assertNoOverlap(actor, site, baseVersion, touched) {
  if (!Number.isInteger(baseVersion) || baseVersion > site.version) throw conflict(site);
  const since = await WebsiteVersion.find({ version: { $gt: baseVersion } })
    .select('touched userId via')
    .lean();
  // One's own quick edits in the browser can overtake each other.
  const others = since.filter(
    (v) =>
      v.touched.includes('*') ||
      !(actor.via === 'web' && v.via === 'web' && String(v.userId) === String(actor.userId)),
  );
  // More happened than the history remembers, so nobody can tell.
  const kept = await WebsiteVersion.find({ version: { $gt: 1 } })
    .sort({ version: 1 })
    .select('version')
    .lean();
  const forgotten = kept.length >= KEEP_VERSIONS && baseVersion < kept[0].version - 1;
  const changed = forgotten ? touched : overlapOf(touched, others);
  if (changed.length) throw conflict(site, changed);
}

/** Names of the operations as people wrote them, checked. Says which one is wrong, and why. */
function readOperations(input) {
  const read = siteOperations.safeParse(input);
  if (read.success) return read.data;
  const problems = read.error.issues.slice(0, 8).map((issue) => {
    const [at, ...path] = issue.path;
    return { operation: at, at: path.join('.'), message: issue.message };
  });
  throw new WorkspaceError(
    'invalid',
    `Nothing was changed. ${problems.map((p) => (p.operation === undefined ? p.message : `Operation ${p.operation + 1}${p.at ? `, ${p.at}` : ''}: ${p.message}`)).join('. ')}`,
    { problems },
  );
}

/** Photos that came out of a note get the id of the website's own copy wherever a change names them. */
const withFiles = (draft, renamed) =>
  Object.keys(renamed).length
    ? JSON.parse(
        Object.entries(renamed).reduce(
          (text, [from, to]) => text.replaceAll(from, to),
          JSON.stringify(draft),
        ),
      )
    : draft;

/**
 * Changes the draft. `baseVersion` is the version the caller last read. With `dryRun` nothing is saved
 * and the answer says what would happen.
 */
export async function changeWebsite(actor, { baseVersion, operations: input, dryRun = false }) {
  const operations = readOperations(input);
  for (let attempt = 0; attempt < 4; attempt++) {
    const site = await loadWebsite();
    const applied = applyOperations(site.draft, operations);
    if (baseVersion !== site.version) await assertNoOverlap(actor, site, baseVersion, applied.touched);
    const draft = dryRun ? applied.draft : withFiles(applied.draft, await adoptFiles(actor, applied.files));
    const next = dryRun ? site : await write(actor, site, draft, applied.touched, applied.summary);
    // Somebody saved in between: look again whether the two changes get along.
    if (!next) continue;
    const live = await liveRelease(site);
    const [before, after] = [await compileDraft(site.draft, live), await compileDraft(draft, live)];
    return {
      version: next.version,
      ids: applied.ids,
      summary: applied.summary,
      changes: diffSites(before.content, after.content),
      problems: after.problems,
    };
  }
  throw conflict(await loadWebsite());
}

// ── History ─────────────────────────────────────────────────────────────────

export async function listVersions() {
  const site = await loadWebsite();
  const found = await WebsiteVersion.find().select('-draft').sort({ version: -1 }).lean();
  return found.map((v) => ({
    version: v.version,
    summary: v.summary,
    by: v.by,
    via: v.via,
    with: v.with,
    at: v.at,
    current: v.version === site.version,
  }));
}

const missing = (what) => new WorkspaceError('not_found', `This ${what} is not kept any more.`);

/** The draft as it was at a version, or as it was when a release was made. */
export async function earlierDraft({ version, release }) {
  await dbConnect();
  const found = release
    ? await WebsiteRelease.findOne({ number: release }).select('draft').lean()
    : await WebsiteVersion.findOne({ version }).select('draft').lean();
  if (!found) throw missing(release ? 'release' : 'version');
  return found.draft;
}

/** Puts the draft back. What is live is not touched, and this can itself be undone. */
export async function restoreDraft(actor, { version, release }) {
  onlyPeople(actor, 'put an earlier version back');
  const draft = await earlierDraft({ version, release });
  const summary = release ? `Went back to release ${release}` : `Went back to version ${version}`;
  const site = await loadWebsite();
  const next = await write(actor, site, draft, ['*'], summary);
  if (!next) throw conflict(await loadWebsite());
  return { version: next.version };
}

/** For an open editor: has somebody else, or an AI app, changed something meanwhile? */
export async function pulse() {
  await dbConnect();
  const site = await Website.findById('website').select('version liveId on').lean();
  const [waiting, inquiries] = await Promise.all([
    WebsiteRelease.findOne({ publishedAt: null }).select('_id').lean(),
    WebsiteInquiry.countDocuments({ doneAt: null }),
  ]);
  return {
    version: site?.version ?? 0,
    state: [site?.liveId, site?.on, waiting?._id].join(),
    inquiries,
  };
}
