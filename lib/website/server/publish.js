// From the draft to what visitors get.
//
// Asking to publish fixes a release: exactly what would go online. A person looks at that one and
// publishes it, naming the fingerprint of what they saw. If anything would come out differently by then,
// nothing happens and they look again. AI apps can only ask.
import { createHash } from 'node:crypto';
import Website from '@/lib/models/Website';
import WebsiteRelease from '@/lib/models/WebsiteRelease';
import { canonicalJson } from '@/lib/workspace/canonical';
import { invalid, notFound, WorkspaceError } from '@/lib/workspace/errors';
import { addresses } from '../compile.js';
import { diffSites } from '../diff.js';
import { applyOperations } from '../draft.js';
import {
  changeWebsite,
  compileDraft,
  earlierDraft,
  liveRelease,
  loadWebsite,
  onlyPeople,
} from './website.js';

const isId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/.test(id);
const hashOf = (content) => createHash('sha256').update(canonicalJson(content)).digest('hex');

/** What publishing would put online right now: the draft, or the draft of an earlier release. */
async function candidate(site, restoredFrom) {
  const draft = restoredFrom ? await earlierDraft({ release: restoredFrom }) : site.draft;
  const { content, problems } = await compileDraft(draft, await liveRelease(site));
  return { draft, content, problems, hash: hashOf(content) };
}

async function createRelease(fields) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await WebsiteRelease.findOne().sort({ number: -1 }).select('number').lean();
    try {
      return (await WebsiteRelease.create({ ...fields, number: (last?.number ?? 0) + 1 })).toObject();
    } catch (error) {
      // Two people asked at once. The other one got the number.
      if (error?.code !== 11000) throw error;
    }
  }
  throw new Error('No number was free for the release.');
}

const authored = (actor) => ({ by: actor.name, via: actor.via, with: actor.with || '' });

/** Fixes what is about to be published so a person can look at exactly that. Nothing goes online here. */
export async function prepareRelease(actor, { version, restore = null, summary = '' } = {}) {
  const site = await loadWebsite();
  if (version !== undefined && version !== site.version)
    throw new WorkspaceError(
      'version_conflict',
      `The draft is at version ${site.version} now. Look at it again before asking to publish.`,
      { version: site.version },
    );
  if (restore) {
    onlyPeople(actor, 'go back to an earlier release');
    const from = await WebsiteRelease.findOne({ number: restore, publishedAt: { $ne: null } })
      .select('_id')
      .lean();
    if (!from) throw notFound('release');
  }
  const now = await candidate(site, restore);
  const open = await WebsiteRelease.findOne({ publishedAt: null })
    .select('-content -draft')
    .sort({ number: -1 })
    .lean();
  if (open && open.hash === now.hash && open.restoredFrom === restore && open.draftVersion === site.version)
    return { id: String(open._id), number: open.number, problems: now.problems };
  const live = await liveRelease(site);
  if (live && live.hash === now.hash)
    throw invalid('There is nothing to publish. Visitors already have exactly this.');
  // Only the newest request is worth a look.
  await WebsiteRelease.deleteMany({ publishedAt: null });
  const made = await createRelease({
    content: now.content,
    draft: now.draft,
    draftVersion: site.version,
    hash: now.hash,
    restoredFrom: restore,
    summary: String(summary).replace(/\s+/g, ' ').trim().slice(0, 300),
    ...authored(actor),
  });
  return { id: String(made._id), number: made.number, problems: now.problems };
}

async function loadRelease(id) {
  const release = isId(id) ? await WebsiteRelease.findById(id).lean() : null;
  if (!release)
    throw new WorkspaceError(
      'not_found',
      'This request to publish is no longer open. Somebody may have asked again since.',
    );
  return release;
}

const stateOf = (site, release) =>
  String(release._id) === String(site.liveId) ? 'live' : release.publishedAt ? 'past' : 'review';

/** Everything a person needs to see before they decide. */
export async function reviewRelease(id) {
  const site = await loadWebsite();
  const release = await loadRelease(id);
  const live = await liveRelease(site);
  const status = stateOf(site, release);
  const now = status === 'review' ? await candidate(site, release.restoredFrom) : null;
  const before = status === 'live' ? null : live;
  const { content } = release;
  const isNew = (kind) => (key) => !before?.content[kind]?.[key];
  const newest = (a, b) => Number(b.isNew) - Number(a.isNew);
  return {
    id: String(release._id),
    number: release.number,
    status,
    /** Something changed since, so this has to be asked for again. */
    stale: now !== null && now.hash !== release.hash,
    hash: release.hash,
    restoredFrom: release.restoredFrom,
    summary: release.summary,
    by: release.by,
    with: release.with,
    at: release.at,
    publishedBy: release.publishedBy,
    publishedAt: release.publishedAt,
    first: !live,
    on: site.on,
    live: live && { number: live.number, at: live.publishedAt },
    changes: status === 'past' ? [] : diffSites(before?.content ?? null, content),
    problems: now?.problems ?? [],
    photos: Object.entries(content.images)
      .map(([key, image]) => ({
        id: key,
        alt: image.alt,
        url: image.sizes[0].url,
        isNew: isNew('images')(key),
      }))
      .sort(newest),
    documents: Object.entries(content.files ?? {})
      .map(([key, file]) => ({ id: key, name: file.name, url: file.url, isNew: isNew('files')(key) }))
      .sort(newest),
    /** What of each table visitors can read, so nothing goes out by accident. */
    lists: content.lists.map((list) => {
      const was = before?.content.lists.find((l) => l.id === list.id);
      return {
        id: list.id,
        name: list.name,
        fields: list.fields.map((f) => ({ label: f.label, isNew: !was?.fields.some((x) => x.id === f.id) })),
        entries: list.entries.map((e) => ({
          title: e.title,
          isNew: !was?.entries.some((x) => x.key === e.key),
        })),
        removed: (was?.entries ?? [])
          .filter((e) => !list.entries.some((x) => x.key === e.key))
          .map((e) => e.title),
      };
    }),
    pages: addresses(content),
  };
}

/** The one step visitors notice. Everything before it can fail without a trace. */
async function putLive(actor, site, release) {
  const at = new Date();
  await WebsiteRelease.updateOne(
    { _id: release._id },
    { $set: { publishedBy: actor.name, publishedAt: at } },
  );
  const done = await Website.updateOne(
    { _id: 'website', liveId: site.liveId },
    { $set: { liveId: release._id, on: true } },
  );
  if (done.matchedCount) return;
  await WebsiteRelease.updateOne({ _id: release._id }, { $set: { publishedBy: '', publishedAt: null } });
  throw new WorkspaceError(
    'version_conflict',
    'Somebody else published at the same moment. Look at the website again first.',
  );
}

const mustBeSound = (problems) => {
  const stop = problems.find((p) => p.level === 'stop');
  if (stop) throw invalid(stop.message);
};

/** `hash` is the fingerprint of what the person looked at. */
export async function publishRelease(actor, id, hash) {
  onlyPeople(actor, 'publish the website');
  const site = await loadWebsite();
  const release = await loadRelease(id);
  // Pressing the button twice publishes once.
  if (stateOf(site, release) === 'live' && release.hash === hash) return { number: release.number };
  const now = release.publishedAt ? null : await candidate(site, release.restoredFrom);
  if (!now || hash !== release.hash || now.hash !== release.hash)
    throw new WorkspaceError(
      'version_conflict',
      'Something changed after this was prepared. Look at the changes again before publishing.',
      { stale: true },
    );
  mustBeSound(now.problems);
  await putLive(actor, site, release);
  return { number: release.number };
}

export async function dropRelease(actor, id) {
  onlyPeople(actor, 'turn down a request to publish');
  await loadWebsite();
  if (isId(id)) await WebsiteRelease.deleteOne({ _id: id, publishedAt: null });
  return { ok: true };
}

export async function listReleases() {
  const site = await loadWebsite();
  const found = await WebsiteRelease.find().select('-draft -content').sort({ number: -1 }).limit(100).lean();
  return found.map((r) => ({
    id: String(r._id),
    number: r.number,
    status: stateOf(site, r),
    by: r.publishedBy || r.by,
    with: r.with,
    at: r.publishedAt ?? r.at,
    restoredFrom: r.restoredFrom,
    summary: r.summary,
  }));
}

/**
 * Takes one page, or one row of a table, off the website now, without publishing whatever else is
 * waiting in the draft. It is kept out of the draft too, so that the next release does not bring it back.
 */
export async function takeDown(actor, { pageId, tableId, rowId }) {
  onlyPeople(actor, 'take a page down');
  const operation = pageId
    ? { op: 'page.update', pageId, hidden: true }
    : { op: 'row.update', tableId, rowId, off: true };
  const site = await loadWebsite();
  const live = await liveRelease(site);
  const has = (draft) =>
    pageId
      ? draft.pages.some((p) => p.id === pageId)
      : draft.tables.some((t) => t.id === tableId && t.rows.some((r) => r.id === rowId));
  let number = null;
  if (live && has(live.draft)) {
    const { draft, summary } = applyOperations(live.draft, [operation]);
    const { content, problems } = await compileDraft(draft, live);
    mustBeSound(problems);
    const release = await createRelease({
      content,
      draft,
      draftVersion: live.draftVersion,
      hash: hashOf(content),
      summary: `Taken down: ${summary}`,
      ...authored(actor),
    });
    await putLive(actor, site, release);
    number = release.number;
  }
  if (has(site.draft)) await changeWebsite(actor, { baseVersion: site.version, operations: [operation] });
  return { number };
}

/** Off, visitors get the pages built into the app again, as before the first release. Nothing is lost. */
export async function switchWebsite(actor, on) {
  onlyPeople(actor, 'switch the website on or off');
  const site = await loadWebsite();
  if (!site.liveId) throw invalid('The website has not been published yet.');
  await Website.updateOne({ _id: 'website' }, { $set: { on: on === true } });
  return { on: on === true };
}

/** Where a file is still needed, in words, or null. Releases can come back, so theirs count too. */
export async function usesOfFile(id) {
  const site = await loadWebsite();
  if (JSON.stringify(site.draft).includes(id)) return 'the draft';
  const kept = await WebsiteRelease.find().select('number draft').lean();
  const release = kept.find((r) => JSON.stringify(r.draft).includes(id));
  return release ? `release ${release.number}` : null;
}
