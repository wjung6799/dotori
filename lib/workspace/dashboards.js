// Dashboards: saved questions to the school's records and how to show the answers.
//
// What the office sees changes only when a person decides it. An AI app hands in a draft, and that
// draft waits until somebody has looked at it and pressed Publish. Nothing here changes a school
// record. Every function that changes something takes the actor first, as in ./notes.js.
import dbConnect from '@/lib/db';
import Dashboard from '@/lib/models/Dashboard';
import DashboardVersion from '@/lib/models/DashboardVersion';
import { SITE_TIMEZONE } from '@/lib/slots';
import { checkDashboard } from './dashboard/check.js';
import { diffDashboards } from './dashboard/diff.js';
import { runDashboard } from './dashboard/evaluate.js';
import { READY_MADE } from './dashboard/readyMade.js';
import { invalid, notFound, WorkspaceError } from './errors.js';
import { today } from './query/dates.js';
import { newEnv, normalizeQuery, runQuery } from './query/engine.js';
import { present } from './query/present.js';
import { schoolSources } from './school.js';

const KEEP_VERSIONS = 60;
const MAX_RECORDS = 500;

const isId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const oneLine = (value, most) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most);
const nameFrom = (value) => {
  const name = oneLine(value, 120);
  if (!name) throw invalid('Give the dashboard a name.');
  return name;
};

async function load(id, { trashed = false } = {}) {
  await dbConnect();
  const found = isId(id) ? await Dashboard.findById(id).lean() : null;
  if (!found) throw notFound('dashboard');
  if (found.trashedAt && !trashed)
    throw new WorkspaceError('not_found', 'This dashboard is in the trash. Restore it first.', {
      trashed: true,
    });
  return found;
}

const onlyPeople = (actor, what) => {
  if (actor.via !== 'web')
    throw new WorkspaceError('forbidden', `Only a person can ${what}, in Dotori under Dashboards.`);
};

// ── What the screens and AI apps get to see ─────────────────────────────────

/** Who wrote a version: { by, via, with, summary, at }. */
const authorOf = ({ definition: _, ...author }) => author;

const summaryOf = (d) => ({
  id: String(d._id),
  name: d.name,
  description: d.description,
  published: d.version > 0,
  version: d.version,
  revision: d.revision,
  draft: d.draft ? authorOf(d.draft) : null,
  updatedBy: d.updatedByName,
  updatedAt: d.updatedAt,
  trashed: Boolean(d.trashedAt),
});

const LIST_FIELDS = '-live -draft.definition';

export async function listDashboards() {
  await dbConnect();
  const found = await Dashboard.find({ trashedAt: null })
    .select(LIST_FIELDS)
    .collation({ locale: 'en', numericOrdering: true })
    .sort({ name: 1 })
    .lean();
  return found.map(summaryOf);
}

export async function listTrash() {
  await dbConnect();
  const found = await Dashboard.find({ trashedAt: { $ne: null } })
    .select(LIST_FIELDS)
    .sort({ trashedAt: -1 })
    .lean();
  return found.map((d) => ({ ...summaryOf(d), trashedBy: d.trashedByName, trashedAt: d.trashedAt }));
}

/** `definitions` adds what it is made of; the screens get that together with the numbers instead. */
export async function getDashboard(id, { definitions = false } = {}) {
  const found = await load(id, { trashed: true });
  return {
    ...summaryOf(found),
    live: found.live && (definitions ? found.live : authorOf(found.live)),
    draft: found.draft && (definitions ? found.draft : authorOf(found.draft)),
  };
}

// ── The numbers ─────────────────────────────────────────────────────────────

const now = () => today(SITE_TIMEZONE);

/** `show` is 'live', 'draft' or the id of a version. `given` holds what the controls are set to. */
export async function viewDashboard(id, { show = 'live', given = {} } = {}) {
  const found = await load(id);
  const body = show === 'live' || show === 'draft' ? found[show] : (await loadVersion(id, show)).body;
  if (!body)
    throw new WorkspaceError(
      'not_found',
      show === 'draft' ? 'There is no draft any more.' : 'This dashboard is not published yet.',
    );
  const { definition } = body;
  return {
    name: found.name,
    definition,
    data: runDashboard(definition, { sources: await schoolSources(), today: now(), given }),
  };
}

/** The live version and the draft on the same records, and what is different between them. */
export async function reviewDraft(id) {
  const found = await load(id);
  if (!found.draft) throw new WorkspaceError('not_found', 'There is no draft any more.');
  return {
    ...(await getDashboard(id)),
    changes: found.live ? diffDashboards(found.live.definition, found.draft.definition) : null,
  };
}

/** The records behind a number, as the console's own lists show them. */
export async function recordsBehind(source, ids) {
  const sources = await schoolSources();
  const from = sources.get(source);
  if (!from || !Array.isArray(ids)) throw invalid('These records cannot be shown.');
  const wanted = new Set(ids.slice(0, MAX_RECORDS));
  const rows = from.rows.filter((row) => wanted.has(row.id));
  const env = newEnv({ today: now(), sources: new Map(sources).set(source, { ...from, rows }) });
  const result = present(
    runQuery('records', normalizeQuery({ source, fields: from.main, sort: from.order }), env),
    env,
  );
  return {
    name: from.name,
    page: { href: from.page, name: from.pageName },
    columns: result.columns,
    rows: result.rows,
    // Something may have been deleted since the number was counted.
    total: Math.max(rows.length, new Set(ids).size),
  };
}

// ── Checking ────────────────────────────────────────────────────────────────

/** Tries a definition on today's records without keeping anything. */
export async function tryDefinition(input, given) {
  return checkDashboard(input, { sources: await schoolSources(), today: now(), given });
}

async function checked(input) {
  const result = await tryDefinition(input);
  const { problems } = result;
  if (problems.length)
    throw invalid(
      `Nothing was saved. ${problems.length === 1 ? 'One thing has' : `${problems.length} things have`} to be put right first.`,
      { problems },
    );
  return result;
}

// ── Changing ────────────────────────────────────────────────────────────────

const stamp = (actor, at = new Date()) => ({ updatedByName: actor.name, updatedAt: at });
const bodyOf = (actor, definition, summary, at = new Date()) => ({
  definition,
  by: actor.name,
  via: actor.via,
  with: actor.with || '',
  summary: oneLine(summary, 300),
  at,
});

const conflict = (current) =>
  new WorkspaceError(
    'version_conflict',
    'This dashboard was changed in the meantime. Look at it again before you go on.',
    { revision: current.revision, updated_by: current.updatedByName },
  );

/** Applies a change only to the revision the actor has seen. */
async function change(found, revision, set) {
  // Mongoose drops an undefined condition, which would then match any revision.
  if (!Number.isInteger(revision)) throw conflict(found);
  const next = await Dashboard.findOneAndUpdate(
    { _id: found._id, revision, trashedAt: null },
    { $set: set, $inc: { revision: 1 } },
    { new: true },
  ).lean();
  if (!next) throw conflict(await load(String(found._id)));
  return next;
}

/** Puts something into the history, and drops what is older than anybody will look at. */
async function remember(dashboardId, version, body, more = {}) {
  if (version) {
    await DashboardVersion.updateOne(
      { dashboardId, version },
      { $setOnInsert: { body, at: body.publishedAt ?? body.at } },
      { upsert: true },
    );
  } else await DashboardVersion.create({ dashboardId, version, body, ...more });
  const old = await DashboardVersion.find({ dashboardId })
    .sort({ at: -1 })
    .skip(KEEP_VERSIONS)
    .select('_id')
    .lean();
  if (old.length) await DashboardVersion.deleteMany({ _id: { $in: old.map((v) => v._id) } });
}

/** Makes something the live version. What it replaces is in the history before it goes. */
async function putLive(actor, found, revision, body, more = {}) {
  if (found.live) await remember(found._id, found.version, found.live);
  const at = new Date();
  const live = { ...body, publishedBy: actor.name, publishedAt: at };
  const version = found.version + 1;
  const next = await change(found, revision, { live, version, ...more, ...stamp(actor, at) });
  await remember(found._id, version, live);
  return summaryOf(next);
}

async function create(actor, { name, description = '', live = null, draft = null }) {
  await dbConnect();
  const at = new Date();
  const made = await Dashboard.create({
    name: nameFrom(name),
    description: oneLine(description, 300),
    live: live && { ...live, publishedBy: actor.name, publishedAt: at },
    version: live ? 1 : 0,
    draft,
    createdBy: actor.userId,
    ...stamp(actor, at),
  });
  if (live) await remember(made._id, 1, made.live);
  return summaryOf(made);
}

/** The ready-made dashboards, without what they are made of. */
export const readyMade = () => READY_MADE.map(({ id, name, about }) => ({ id, name, about }));

export async function addReadyMade(actor, id) {
  onlyPeople(actor, 'add a ready-made dashboard');
  const one = READY_MADE.find((d) => d.id === id);
  if (!one) throw notFound('ready-made dashboard');
  const { definition } = await checked(one.definition);
  return create(actor, {
    name: one.name,
    description: one.about,
    live: bodyOf(actor, definition, 'Added from the ready-made ones'),
  });
}

/**
 * Hands in a draft: for a new dashboard, or for the one with this id. `revision` is the one the
 * definition was written against. The live version stays as it is.
 */
export async function saveDraft(actor, { id, revision, name, description, definition: input, summary }) {
  const found = id ? await load(id) : null;
  if (found && found.revision !== revision) throw conflict(found);
  const { definition, warnings, data } = await checked(input);
  const draft = bodyOf(actor, definition, summary);
  if (!found) {
    const made = await create(actor, { name, description, draft });
    return { dashboard: made, warnings, definition, data };
  }
  // Somebody else's suggestion is set aside, not lost.
  const other = found.draft && (found.draft.with !== draft.with || found.draft.by !== draft.by);
  const next = await change(found, revision, { draft, ...stamp(actor) });
  if (other) await remember(found._id, 0, found.draft, { discardedBy: draft.with || draft.by });
  return { dashboard: summaryOf(next), warnings, definition, data };
}

export async function publishDraft(actor, id, revision) {
  onlyPeople(actor, 'publish a dashboard');
  const found = await load(id);
  if (!found.draft) throw new WorkspaceError('not_found', 'There is no draft any more.');
  return putLive(actor, found, revision, found.draft, { draft: null });
}

/** Turns a draft down. A dashboard that was only ever a draft goes to the trash with it. */
export async function discardDraft(actor, id, revision) {
  onlyPeople(actor, 'discard a draft');
  const found = await load(id);
  if (!found.draft) throw new WorkspaceError('not_found', 'There is no draft any more.');
  if (!found.live) {
    const at = new Date();
    return summaryOf(
      await change(found, revision, { trashedAt: at, trashedByName: actor.name, ...stamp(actor, at) }),
    );
  }
  const next = await change(found, revision, { draft: null, ...stamp(actor) });
  await remember(found._id, 0, found.draft, { discardedBy: actor.name });
  return summaryOf(next);
}

export async function renameDashboard(actor, id, { name, description }) {
  onlyPeople(actor, 'rename a dashboard');
  const found = await load(id);
  const next = await Dashboard.findByIdAndUpdate(
    found._id,
    {
      $set: {
        ...(name === undefined ? {} : { name: nameFrom(name) }),
        ...(description === undefined ? {} : { description: oneLine(description, 300) }),
        ...stamp(actor),
      },
    },
    { new: true },
  ).lean();
  return summaryOf(next);
}

export async function duplicateDashboard(actor, id) {
  onlyPeople(actor, 'copy a dashboard');
  const { name, description, live } = await load(id);
  if (!live) throw invalid('Publish this dashboard first.');
  return create(actor, {
    name: `${name.slice(0, 110)} (copy)`,
    description,
    live: bodyOf(actor, live.definition, `Copied from “${name}”`),
  });
}

export async function trashDashboard(actor, id) {
  onlyPeople(actor, 'delete a dashboard');
  const found = await load(id);
  const at = new Date();
  await Dashboard.updateOne({ _id: found._id }, { $set: { trashedAt: at, trashedByName: actor.name } });
  return { id };
}

export async function untrashDashboard(actor, id) {
  onlyPeople(actor, 'restore a dashboard');
  const found = await load(id, { trashed: true });
  const next = await Dashboard.findByIdAndUpdate(
    found._id,
    { $set: { trashedAt: null, trashedByName: '' } },
    { new: true },
  ).lean();
  return summaryOf(next);
}

/** Only what is in the trash already can go for good. */
export async function deleteForever(actor, id) {
  onlyPeople(actor, 'delete a dashboard');
  const found = await load(id, { trashed: true });
  if (!found.trashedAt) throw invalid('Move the dashboard to the trash first.');
  await Dashboard.deleteOne({ _id: found._id });
  await DashboardVersion.deleteMany({ dashboardId: found._id });
  return { id };
}

// ── History ─────────────────────────────────────────────────────────────────

async function loadVersion(id, versionId) {
  const found = isId(versionId)
    ? await DashboardVersion.findOne({ _id: versionId, dashboardId: id }).lean()
    : null;
  if (!found) throw notFound('version');
  return found;
}

export async function listVersions(id) {
  const { version: live } = await load(id, { trashed: true });
  const found = await DashboardVersion.find({ dashboardId: id })
    .select('-body.definition')
    .sort({ at: -1 })
    .lean();
  return found.map((v) => ({
    id: String(v._id),
    version: v.version,
    live: v.version > 0 && v.version === live,
    discardedBy: v.discardedBy,
    ...v.body,
    at: v.at,
  }));
}

/** Puts an earlier version, or a draft that was turned down, live again as a new version. */
export async function restoreVersion(actor, id, versionId) {
  onlyPeople(actor, 'restore a version');
  const found = await load(id);
  const { version, body } = await loadVersion(id, versionId);
  if (version && version === found.version) throw invalid('This is the live version already.');
  const summary = version
    ? `Restored version ${version}`
    : `Restored: ${body.summary || 'a discarded draft'}`;
  return putLive(actor, found, found.revision, bodyOf(actor, body.definition, summary));
}
