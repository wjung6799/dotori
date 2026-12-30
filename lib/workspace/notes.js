// Notes: the staff's own pages, kept as a tree. The console and AI clients both
// come through here, so the rules (nothing is overwritten unseen, everything can
// be undone) hold for either.
//
// Every function takes the actor first: { userId, name, via: 'web' | 'mcp', with }.
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Dashboard from '@/lib/models/Dashboard';
import Note from '@/lib/models/Note';
import NoteFile from '@/lib/models/NoteFile';
import NoteVersion from '@/lib/models/NoteVersion';
import {
  apiToBlock,
  BlockError,
  blocksToPlainText,
  diffBlocks,
  fileIdFromUrl,
  findBlock,
  normalizeBlocks,
  trimTrailingEmpty,
  walk,
} from './blocks.js';
import { canonicalJson } from './canonical.js';
import { invalid, notFound, WorkspaceError } from './errors.js';
import { removeFiles } from './files.js';

const GAP = 1024;
const MAX_BYTES = 1_500_000;
const KEEP_VERSIONS = 100;
const MINUTE = 60_000;

const newBlockId = () => crypto.randomUUID();
export const isId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const objectId = (id) => new mongoose.Types.ObjectId(String(id));
const str = (id) => (id ? String(id) : null);
const cleanTitle = (title) =>
  String(title ?? '')
    .normalize('NFC')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 300);
const cleanIcon = (icon) =>
  String(icon ?? '')
    .trim()
    .slice(0, 16);
const stampOf = (actor) => ({
  updatedBy: actor.userId,
  updatedByName: actor.name,
  updatedVia: actor.via,
  updatedWith: actor.with || '',
  updatedAt: new Date(),
});

function parse(input) {
  let blocks;
  try {
    blocks = trimTrailingEmpty(normalizeBlocks(input, { newId: newBlockId }));
  } catch (error) {
    if (error instanceof BlockError) throw invalid(error.message);
    throw error;
  }
  if (Buffer.byteLength(JSON.stringify(blocks)) > MAX_BYTES) {
    throw new WorkspaceError(
      'too_large',
      'This note is too long to save. Move part of it into another note.',
    );
  }
  return blocks;
}

const filesIn = (blocks) => [
  ...new Set([...walk(blocks)].map(({ block }) => fileIdFromUrl(block.props.url)).filter(Boolean)),
];
const bodyFields = (blocks) => ({
  content: blocks,
  text: blocksToPlainText(blocks).slice(0, 200_000),
  files: filesIn(blocks),
});

/** An AI may only link to things that are really there. A person's editor offers nothing else. */
async function checkLinks(actor, before, after) {
  if (actor.via !== 'mcp') return;
  const idsIn = (blocks, prop) =>
    new Set(
      [...walk(blocks)]
        .map(({ block }) => (prop === 'file' ? fileIdFromUrl(block.props.url) : block.props[prop]))
        .filter(Boolean),
    );
  for (const [prop, Model, what] of [
    ['noteId', Note, 'note'],
    ['dashboardId', Dashboard, 'dashboard'],
    ['file', NoteFile, 'file'],
  ]) {
    const known = idsIn(before, prop);
    for (const id of idsIn(after, prop)) {
      if (known.has(id)) continue;
      const found =
        isId(id) && (await Model.exists(what === 'file' ? { _id: id } : { _id: id, trashedAt: null }));
      if (!found) throw invalid(`There is no ${what} with the id "${id}".`);
    }
  }
}

async function load(id, { trashed = false } = {}) {
  await dbConnect();
  const note = isId(id) ? await Note.findById(id).lean() : null;
  if (!note) throw notFound('note');
  if (note.trashedAt && !trashed) {
    throw new WorkspaceError('not_found', 'This note is in the trash. Restore it first.', { trashed: true });
  }
  return note;
}

// ── History ──────────────────────────────────────────────────────────────────

async function snapshot(actor, note, summary = '') {
  const now = new Date();
  const picture = {
    version: note.version,
    title: note.title,
    icon: note.icon,
    content: note.content,
    files: note.files ?? [],
  };
  if (actor.via === 'web' && !summary) {
    const last = await NoteVersion.findOne({ noteId: note._id })
      .sort({ updatedAt: -1 })
      .select('authorId via summary createdAt updatedAt')
      .lean();
    const sameSitting =
      last &&
      last.via === 'web' &&
      !last.summary &&
      String(last.authorId) === String(actor.userId) &&
      now - last.updatedAt < 3 * MINUTE &&
      now - last.createdAt < 15 * MINUTE;
    if (sameSitting) {
      await NoteVersion.updateOne({ _id: last._id }, { $set: { ...picture, updatedAt: now } });
      return;
    }
  }
  await NoteVersion.create({
    noteId: note._id,
    ...picture,
    authorId: actor.userId,
    authorName: actor.name,
    via: actor.via,
    with: actor.with || '',
    summary: String(summary).slice(0, 200),
    createdAt: now,
    updatedAt: now,
  });
  const old = await NoteVersion.find({ noteId: note._id })
    .sort({ updatedAt: -1 })
    .skip(KEEP_VERSIONS)
    .select('_id')
    .lean();
  if (old.length) await NoteVersion.deleteMany({ _id: { $in: old.map((v) => v._id) } });
}

/** Before an AI changes a note, make sure what it replaces is in the history. */
async function keepCurrent(note) {
  const last = await NoteVersion.findOne({ noteId: note._id })
    .sort({ updatedAt: -1 })
    .select('version title icon')
    .lean();
  if (last && last.version === note.version && last.title === note.title && last.icon === note.icon) return;
  await NoteVersion.create({
    noteId: note._id,
    version: note.version,
    title: note.title,
    icon: note.icon,
    content: note.content,
    files: note.files ?? [],
    authorId: note.updatedBy,
    authorName: note.updatedByName,
    via: note.updatedVia,
    with: note.updatedWith,
    createdAt: note.updatedAt,
    updatedAt: note.updatedAt,
  });
}

/** Where "Undo" goes when the last change was an AI's: the state before its run of changes. */
async function aiChange(note) {
  if (note.updatedVia !== 'mcp') return null;
  const versions = await NoteVersion.find({ noteId: note._id, version: { $gt: 0 } })
    .sort({ updatedAt: -1 })
    .select('via with updatedAt summary')
    .limit(50)
    .lean();
  const before = versions.find((v) => v.via !== 'mcp');
  const run = before ? versions.slice(0, versions.indexOf(before)) : versions;
  return {
    with: note.updatedWith,
    at: note.updatedAt,
    summary: run.find((v) => v.summary)?.summary || '',
    changes: run.length,
    undoTo: before ? String(before._id) : null,
  };
}

// ── Reading ──────────────────────────────────────────────────────────────────

const listed = (note, actor) => ({
  id: String(note._id),
  parentId: str(note.parentId),
  title: note.title,
  icon: note.icon,
  position: note.position,
  starred: (note.starredBy ?? []).some((id) => String(id) === String(actor.userId)),
  updatedAt: note.updatedAt,
  updatedBy: note.updatedByName,
  updatedVia: note.updatedVia,
  updatedWith: note.updatedWith,
});

async function present(actor, note) {
  return {
    ...listed(note, actor),
    wide: note.wide,
    blocks: note.content,
    version: note.version,
    trashed: Boolean(note.trashedAt),
    createdAt: note.createdAt,
    updatedById: str(note.updatedBy),
    ai: await aiChange(note),
  };
}

export async function listNotes(actor) {
  await dbConnect();
  const notes = await Note.find({ trashedAt: null })
    .select('-content -text -files')
    .sort({ position: 1, createdAt: 1 })
    .lean();
  return { notes: notes.map((n) => listed(n, actor)), stamp: await treeStamp() };
}

async function treeStamp() {
  const newest = await Note.findOne().sort({ treeAt: -1 }).select('treeAt').lean();
  return newest?.treeAt ? newest.treeAt.getTime() : 0;
}

/** Cheap enough to ask every few seconds: has the list or the open note changed? */
export async function pulse(noteId) {
  await dbConnect();
  const [stamp, note] = await Promise.all([
    treeStamp(),
    isId(noteId) ? Note.findById(noteId).select('version updatedAt trashedAt').lean() : null,
  ]);
  return {
    stamp,
    note: note && { version: note.version, updatedAt: note.updatedAt, trashed: Boolean(note.trashedAt) },
  };
}

export const getNote = async (actor, id) => present(actor, await load(id, { trashed: true }));

export async function searchNotes(actor, query, limit = 30) {
  await dbConnect();
  const words = String(query ?? '')
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  if (!words.length) return [];
  const patterns = words.map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  const found = await Note.find({
    trashedAt: null,
    $and: patterns.map((p) => ({ $or: [{ title: p }, { text: p }] })),
  })
    .select('-content -files')
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean();
  const inTitle = (note) => patterns.every((p) => p.test(note.title));
  const all = await Note.find({ trashedAt: null }).select('title parentId').lean();
  const byId = new Map(all.map((n) => [String(n._id), n]));
  const pathOf = (note) => {
    const path = [];
    for (let at = byId.get(str(note.parentId)); at && path.length < 20; at = byId.get(str(at.parentId)))
      path.unshift(at.title || 'Untitled');
    return path;
  };
  return [...found.filter(inTitle), ...found.filter((n) => !inTitle(n))].slice(0, limit).map((note) => {
    const at = Math.max(0, note.text.search(patterns[0]));
    const from = Math.max(0, at - 40);
    return {
      ...listed(note, actor),
      path: pathOf(note),
      snippet: `${from ? '…' : ''}${note.text.slice(from, from + 160).replace(/\s+/g, ' ')}`.trim(),
    };
  });
}

// ── Writing ──────────────────────────────────────────────────────────────────

async function nextPosition(parentId) {
  const last = await Note.findOne({ parentId, trashedAt: null })
    .sort({ position: -1 })
    .select('position')
    .lean();
  return (last?.position ?? 0) + GAP;
}

export async function createNote(actor, { title, icon, parentId = null, blocks = [], wide = false } = {}) {
  await dbConnect();
  if (parentId) await load(parentId);
  const content = parse(blocks);
  await checkLinks(actor, [], content);
  const parent = parentId ? objectId(parentId) : null;
  const made = await Note.create({
    ...bodyFields(content),
    title: cleanTitle(title),
    icon: cleanIcon(icon),
    wide,
    parentId: parent,
    position: await nextPosition(parent),
    createdBy: actor.userId,
    ...stampOf(actor),
  });
  const note = made.toObject();
  // A blank new note has nothing worth going back to; its first save starts the history.
  if (content.length || note.title)
    await snapshot(actor, note, actor.via === 'mcp' ? 'Created this note' : '');
  return present(actor, note);
}

async function writeBody(actor, note, content, summary) {
  await checkLinks(actor, note.content, content);
  if (actor.via === 'mcp') await keepCurrent(note);
  const updated = await Note.findOneAndUpdate(
    { _id: note._id, version: note.version, trashedAt: null },
    { $set: { ...bodyFields(content), ...stampOf(actor) }, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (!updated) throw conflict(await load(String(note._id)));
  await snapshot(actor, updated, summary);
  return updated;
}

const conflict = (latest) =>
  new WorkspaceError(
    'version_conflict',
    'This note was changed in the meantime. Read it again and redo your change on top of it.',
    {
      latestVersion: latest.version,
      latestBlocks: latest.content,
      updatedById: str(latest.updatedBy),
      updatedBy: latest.updatedByName,
      updatedVia: latest.updatedVia,
      updatedWith: latest.updatedWith,
    },
  );

/** The editor's save: the whole body, and the version the editor started from. */
export async function saveBody(actor, id, { baseVersion, blocks }) {
  const note = await load(id);
  const content = parse(blocks);
  if (canonicalJson(content) === canonicalJson(note.content))
    return { version: note.version, updatedAt: note.updatedAt };
  if (note.version !== baseVersion) throw conflict(note);
  const updated = await writeBody(actor, note, content, '');
  return { version: updated.version, updatedAt: updated.updatedAt };
}

/** Keeps the draft nobody chose in a conflict, so it can still be brought back from the history. */
export async function setAside(actor, id, { blocks, whose }) {
  const note = await load(id);
  const content = parse(blocks);
  // Version 0: this text never was the note, so undoing must not land on it.
  await snapshot(
    actor,
    { ...note, version: 0, content, files: filesIn(content) },
    whose === 'mine' ? 'Your draft, set aside in a conflict' : 'Replaced in a conflict',
  );
  return { ok: true };
}

/** An AI's edit: single blocks are added, changed, moved or deleted; the rest is left alone. */
export async function editBlocks(actor, id, { baseVersion, operations, summary }) {
  const note = await load(id);
  if (note.version !== baseVersion) throw conflict(note);
  const next = parse(applyOperations(note.content, operations));
  const changes = diffBlocks(note.content, next);
  if (canonicalJson(next) === canonicalJson(note.content))
    return { note: await present(actor, note), changes };
  const updated = await writeBody(actor, note, next, summary);
  return { note: await present(actor, updated), changes };
}

function applyOperations(source, operations) {
  const blocks = structuredClone(source);
  const need = (id) => {
    const found = findBlock(blocks, id);
    if (!found)
      throw invalid(`Block "${id}" is not in this note. Read the note again to see its blocks.`, {
        block_id: id,
      });
    return found;
  };
  const place = (items, { after, before, parent, position }) => {
    if (after ?? before) {
      const { siblings, index } = need(after ?? before);
      siblings.splice(after ? index + 1 : index, 0, ...items);
      return;
    }
    const siblings = parent ? need(parent).block.children : blocks;
    siblings.splice(position === 'start' ? 0 : siblings.length, 0, ...items);
  };
  const read = (list) => {
    try {
      return normalizeBlocks(list, { newId: newBlockId });
    } catch (error) {
      if (error instanceof BlockError) throw invalid(error.message);
      throw error;
    }
  };
  for (const operation of operations) {
    if (operation.op === 'update') {
      const found = need(operation.block_id);
      const raw = guard(() =>
        apiToBlock({ ...operation.block, type: operation.block.type ?? found.block.type }, found.block),
      );
      found.siblings[found.index] = read([raw])[0];
    } else if (operation.op === 'insert') {
      const taken = new Set([...walk(blocks)].map(({ block }) => block.id));
      const items = read(guard(() => operation.blocks.map((b) => apiToBlock(b))));
      for (const { block } of walk(items)) if (taken.has(block.id)) block.id = newBlockId();
      place(items, operation);
    } else if (operation.op === 'delete') {
      for (const id of operation.block_ids) {
        const { siblings, index } = need(id);
        siblings.splice(index, 1);
      }
    } else if (operation.op === 'move') {
      const { block, siblings, index } = need(operation.block_id);
      const anchor = operation.after ?? operation.before ?? operation.parent;
      if (anchor && (anchor === block.id || findBlock(block.children, anchor)))
        throw invalid('A block cannot be moved inside itself.');
      siblings.splice(index, 1);
      place([block], operation);
    }
  }
  return blocks;
}

/** Turns "this is not a block" into an answer the caller can act on. */
export function guard(run) {
  try {
    return run();
  } catch (error) {
    if (error instanceof BlockError) throw invalid(error.message);
    throw error;
  }
}

/** Name, icon and width. These never conflict with somebody typing in the note. */
export async function updateNote(actor, id, { title, icon, wide }) {
  const note = await load(id);
  const next = {
    title: title === undefined ? note.title : cleanTitle(title),
    icon: icon === undefined ? note.icon : cleanIcon(icon),
    wide: wide === undefined ? note.wide : Boolean(wide),
  };
  const renamed = next.title !== note.title || next.icon !== note.icon;
  if (!renamed && next.wide === note.wide) return present(actor, note);
  if (renamed && actor.via === 'mcp') await keepCurrent(note);
  const updated = await Note.findByIdAndUpdate(
    note._id,
    { $set: { ...next, ...(renamed ? { ...stampOf(actor), treeAt: new Date() } : {}) } },
    { new: true },
  ).lean();
  if (renamed)
    await snapshot(actor, updated, actor.via === 'mcp' ? `Renamed from “${note.title || 'Untitled'}”` : '');
  return present(actor, updated);
}

export async function starNote(actor, id, starred) {
  const note = await load(id);
  await Note.updateOne(
    { _id: note._id },
    { [starred ? '$addToSet' : '$pull']: { starredBy: actor.userId }, $set: { treeAt: new Date() } },
  );
  return { starred: Boolean(starred) };
}

/** Everything under a note, itself included. The whole tree is small, so it is read once. */
async function familyOf(id, filter = { trashedAt: null }) {
  const all = await Note.find(filter).select('parentId').lean();
  const children = new Map();
  for (const n of all)
    children.set(str(n.parentId), [...(children.get(str(n.parentId)) ?? []), String(n._id)]);
  const ids = [];
  const visit = (at) => {
    if (ids.includes(at)) return;
    ids.push(at);
    for (const child of children.get(at) ?? []) visit(child);
  };
  visit(String(id));
  return ids;
}

/** Puts a note under another one (or at the top), before a given sibling or at the end. */
export async function moveNote(actor, id, { parentId = null, beforeId = null }) {
  const note = await load(id);
  if (parentId) {
    await load(parentId);
    if ((await familyOf(id)).includes(String(parentId)))
      throw invalid('A note cannot be moved inside itself or one of its own notes.');
  }
  const parent = parentId ? objectId(parentId) : null;
  const siblings = await Note.find({ parentId: parent, trashedAt: null, _id: { $ne: note._id } })
    .select('position')
    .sort({ position: 1, createdAt: 1 })
    .lean();
  const at = beforeId ? siblings.findIndex((s) => String(s._id) === String(beforeId)) : -1;
  let position;
  if (at === -1) position = (siblings.at(-1)?.position ?? 0) + GAP;
  else {
    const above = at ? siblings[at - 1].position : siblings[0].position - 2 * GAP;
    position = (above + siblings[at].position) / 2;
    if (!(position > above && position < siblings[at].position)) {
      // No room left between the two numbers: space the list out again.
      siblings.splice(at, 0, note);
      await Note.bulkWrite(
        siblings.map((s, i) => ({
          updateOne: { filter: { _id: s._id }, update: { $set: { position: (i + 1) * GAP } } },
        })),
      );
      position = (at + 1) * GAP;
    }
  }
  const updated = await Note.findByIdAndUpdate(
    note._id,
    { $set: { parentId: parent, position, treeAt: new Date() } },
    { new: true },
  ).lean();
  return present(actor, updated);
}

/** Copies a note and everything inside it, next to the original. */
export async function duplicateNote(actor, id) {
  const note = await load(id);
  const fresh = (blocks) => blocks.map((b) => ({ ...b, id: newBlockId(), children: fresh(b.children) }));
  const copy = async (source, parentId, title) => {
    const made = await Note.create({
      ...bodyFields(fresh(source.content)),
      title,
      icon: source.icon,
      wide: source.wide,
      parentId,
      position: parentId === source.parentId ? await nextPosition(parentId) : source.position,
      createdBy: actor.userId,
      ...stampOf(actor),
    });
    await snapshot(actor, made.toObject());
    const children = await Note.find({ parentId: source._id, trashedAt: null }).sort({ position: 1 }).lean();
    for (const child of children) await copy(child, made._id, child.title);
    return made.toObject();
  };
  const made = await copy(note, note.parentId, `${note.title || 'Untitled'} (copy)`);
  const siblings = await Note.find({ parentId: note.parentId, trashedAt: null, _id: { $ne: made._id } })
    .sort({ position: 1, createdAt: 1 })
    .select('_id')
    .lean();
  const next = siblings[siblings.findIndex((s) => String(s._id) === String(note._id)) + 1];
  return next
    ? moveNote(actor, String(made._id), { parentId: str(note.parentId), beforeId: String(next._id) })
    : present(actor, made);
}

// ── Trash ────────────────────────────────────────────────────────────────────

export async function trashNote(actor, id) {
  const note = await load(id, { trashed: true });
  if (note.trashedAt) return { id: String(note._id), count: 0 };
  const now = new Date();
  const result = await Note.updateMany(
    { _id: { $in: await familyOf(id) }, trashedAt: null },
    { $set: { trashedAt: now, trashRoot: note._id, trashedByName: actor.name, treeAt: now } },
  );
  return { id: String(note._id), count: result.modifiedCount };
}

export async function restoreNote(actor, id) {
  const note = await load(id, { trashed: true });
  if (!note.trashedAt) return { id: String(note._id), movedToTop: false };
  const parent = note.parentId ? await Note.findById(note.parentId).select('trashedAt').lean() : null;
  // Its old place may be in the trash itself, or gone. Then it comes back at the top.
  const movedToTop = Boolean(note.parentId) && (!parent || Boolean(parent.trashedAt));
  const back = { trashedAt: null, trashRoot: null, trashedByName: '', treeAt: new Date() };
  if (movedToTop)
    await Note.updateOne({ _id: note._id }, { $set: { parentId: null, position: await nextPosition(null) } });
  // A note that went to the trash with its parent can be taken out by itself, with what is under it.
  const own = String(note.trashRoot) === String(note._id);
  const ids = own ? null : await familyOf(id, { trashRoot: note.trashRoot });
  await Note.updateMany(own ? { trashRoot: note._id } : { _id: { $in: ids } }, { $set: back });
  return { id: String(note._id), movedToTop };
}

export async function listTrash() {
  await dbConnect();
  const notes = await Note.find({ trashedAt: { $ne: null } })
    .select('title icon trashedAt trashedByName trashRoot parentId')
    .sort({ trashedAt: -1 })
    .lean();
  const inside = new Map();
  for (const n of notes)
    if (String(n.trashRoot) !== String(n._id))
      inside.set(String(n.trashRoot), (inside.get(String(n.trashRoot)) ?? 0) + 1);
  return notes
    .filter((n) => String(n.trashRoot) === String(n._id))
    .map((n) => ({
      id: String(n._id),
      title: n.title,
      icon: n.icon,
      trashedAt: n.trashedAt,
      trashedBy: n.trashedByName,
      inside: inside.get(String(n._id)) ?? 0,
    }));
}

/** Only from the trash, and only by a person. There is no way back from this one. */
export async function deleteForever(actor, id) {
  if (actor.via !== 'web')
    throw new WorkspaceError('forbidden', 'Only a person can delete a note for good, in the console.');
  const note = await load(id, { trashed: true });
  if (!note.trashedAt) throw invalid('Move the note to the trash first.');
  const notes = await Note.find({ $or: [{ _id: note._id }, { trashRoot: note._id }] })
    .select('files')
    .lean();
  const ids = notes.map((n) => n._id);
  const versions = await NoteVersion.find({ noteId: { $in: ids } })
    .select('files')
    .lean();
  const files = [...new Set([...notes, ...versions].flatMap((d) => d.files ?? []))];
  await Note.deleteMany({ _id: { $in: ids } });
  await NoteVersion.deleteMany({ noteId: { $in: ids } });
  // A picture pasted into another note as well stays for as long as that note needs it.
  const unused = [];
  for (const file of files) {
    if (!(await Note.exists({ files: file })) && !(await NoteVersion.exists({ files: file })))
      unused.push(file);
  }
  await removeFiles(unused);
  return { deleted: ids.length };
}

// ── Versions ─────────────────────────────────────────────────────────────────

export async function listVersions(id) {
  const note = await load(id, { trashed: true });
  const versions = await NoteVersion.find({ noteId: note._id })
    .select('-content -files')
    .sort({ updatedAt: -1 })
    .limit(KEEP_VERSIONS)
    .lean();
  return versions.map((v) => ({
    id: String(v._id),
    version: v.version,
    title: v.title,
    icon: v.icon,
    by: v.authorName,
    via: v.via,
    with: v.with,
    summary: v.summary,
    at: v.updatedAt,
    now: v.version === note.version && v.title === note.title && v.icon === note.icon,
  }));
}

async function loadVersion(noteId, versionId) {
  const version = isId(versionId) ? await NoteVersion.findOne({ _id: versionId, noteId }).lean() : null;
  if (!version) throw notFound('version');
  return version;
}

/** One version, and what it changed compared with the one before it. */
export async function getVersion(id, versionId) {
  const note = await load(id, { trashed: true });
  const version = await loadVersion(note._id, versionId);
  const before = await NoteVersion.findOne({ noteId: note._id, updatedAt: { $lt: version.updatedAt } })
    .sort({ updatedAt: -1 })
    .lean();
  const { added, changed, removed } = diffBlocks(before?.content ?? [], version.content);
  return {
    id: String(version._id),
    title: version.title,
    icon: version.icon,
    blocks: version.content,
    changes: before ? { added, changed, removed: removed.length } : null,
  };
}

/** Writes the old text as a new version, so going back can itself be undone. */
export async function restoreVersion(actor, id, versionId) {
  const note = await load(id);
  const version = await loadVersion(note._id, versionId);
  await keepCurrent(note);
  const renamed = version.title !== note.title || version.icon !== note.icon;
  const updated = await Note.findOneAndUpdate(
    { _id: note._id, version: note.version, trashedAt: null },
    {
      $set: {
        ...bodyFields(version.content),
        title: version.title,
        icon: version.icon,
        ...stampOf(actor),
        ...(renamed ? { treeAt: new Date() } : {}),
      },
      $inc: { version: 1 },
    },
    { new: true },
  ).lean();
  if (!updated) throw conflict(await load(id));
  await snapshot(actor, updated, 'Went back to an earlier version');
  return present(actor, updated);
}
