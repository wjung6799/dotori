// The AI apps that staff have let in: what each may do, and what it did.
import { createHash, randomBytes } from 'node:crypto';
import dbConnect from '@/lib/db';
import AiActivity from '@/lib/models/AiActivity';
import AiConnection from '@/lib/models/AiConnection';
import AiToken from '@/lib/models/AiToken';
import User from '@/lib/models/User';
import { invalid, notFound } from './errors.js';
import { nameOf } from './http.js';
import { isId } from './notes.js';

const DAY = 86_400_000;
const KEY_PREFIX = 'dtr_';
const KEY_DAYS = 180;
const PERSON = 'firstName lastName name email passwordChangedAt';

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
export const newSecret = (prefix) => prefix + randomBytes(32).toString('base64url');
export const cleanAccess = (access) => ({ write: access?.write === true, school: access?.school === true });
const cleanName = (name) =>
  String(name ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

/** A reset password shuts out whoever held the old one, and the AI apps they connected with it. */
const outdated = (connection, user) =>
  Boolean(user?.passwordChangedAt && connection.createdAt < user.passwordChangedAt);

/**
 * Who a request to /mcp comes from, or null. Everything is looked up on every request, so
 * disconnecting an app or taking away someone's office role works at once.
 */
export async function connectionFor(token) {
  await dbConnect();
  const now = new Date();
  const hash = sha256(token);
  let connection;
  let expiresAt;
  if (token.startsWith(KEY_PREFIX)) {
    connection = await AiConnection.findOne({ keyHash: hash, revokedAt: null }).lean();
    expiresAt = connection?.expiresAt;
  } else {
    const access = await AiToken.findOne({ hash, kind: 'access' }).lean();
    connection = access && (await AiConnection.findOne({ _id: access.connectionId, revokedAt: null }).lean());
    expiresAt = access?.expiresAt;
  }
  if (!connection || !expiresAt || expiresAt <= now) return null;
  const user = await User.findOne({ _id: connection.userId, role: 'admin' }).select(PERSON).lean();
  if (!user || outdated(connection, user)) return null;
  if (!connection.lastUsedAt || now - connection.lastUsedAt > 60_000)
    await AiConnection.updateOne({ _id: connection._id }, { $set: { lastUsedAt: now } });
  return {
    actor: {
      userId: user._id,
      name: nameOf(user),
      via: 'mcp',
      with: connection.name,
      connection: { id: String(connection._id), access: cleanAccess(connection.access) },
    },
    expiresAt,
  };
}

/** Never lets a failed log entry fail the request it describes. */
export async function logActivity(actor, { tool, kind, ok, summary, link }) {
  try {
    await AiActivity.create({
      connectionId: actor.connection.id,
      tool,
      kind,
      ok,
      summary: String(summary ?? '').slice(0, 300),
      link: link ?? '',
    });
  } catch (error) {
    console.error('AI activity log failed:', error);
  }
}

// ── The console's page ───────────────────────────────────────────────────────

const shown = (c, user, me) => ({
  id: String(c._id),
  name: c.name,
  kind: c.kind,
  returnsTo: c.returnsTo,
  keyEnd: c.keyEnd,
  access: cleanAccess(c.access),
  owner: user ? nameOf(user) : 'Someone who no longer has an account',
  mine: String(c.userId) === String(me),
  createdAt: c.createdAt,
  lastUsedAt: c.lastUsedAt,
  expiresAt: c.expiresAt,
  // It is still in the list, but it no longer gets in.
  stopped: !user
    ? 'no_account'
    : user.role !== 'admin'
      ? 'not_office'
      : outdated(c, user)
        ? 'password'
        : c.expiresAt && c.expiresAt <= new Date()
          ? 'expired'
          : null,
});

/** Everybody's connections: any office account should be able to see and stop all of them. */
export async function listConnections(actor) {
  await dbConnect();
  const connections = await AiConnection.find({ revokedAt: null }).sort({ createdAt: -1 }).lean();
  const users = await User.find({ _id: { $in: connections.map((c) => c.userId) } })
    .select(`${PERSON} role`)
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  // An app that signed in and then stayed away for two months has to sign in again.
  const alive = await AiToken.distinct('connectionId', { kind: 'refresh', expiresAt: { $gt: new Date() } });
  const signedIn = new Set(alive.map(String));
  return connections.map((c) => {
    const entry = shown(c, byId.get(String(c.userId)), actor.userId);
    if (!entry.stopped && c.kind === 'app' && !signedIn.has(entry.id)) entry.stopped = 'expired';
    return entry;
  });
}

/** The key itself is returned once and cannot be shown again. */
export async function createKey(actor, { name, access }) {
  await dbConnect();
  const called = cleanName(name);
  if (!called) throw invalid('Give the key a name, so you can tell later what uses it.');
  const key = newSecret(KEY_PREFIX);
  const made = await AiConnection.create({
    userId: actor.userId,
    name: called,
    kind: 'key',
    access: cleanAccess(access),
    keyHash: sha256(key),
    keyEnd: key.slice(-4),
    expiresAt: new Date(Date.now() + KEY_DAYS * DAY),
  });
  return { key, id: String(made._id) };
}

async function load(id) {
  await dbConnect();
  const connection = isId(id) ? await AiConnection.findOne({ _id: id, revokedAt: null }) : null;
  if (!connection) throw notFound('connection');
  return connection;
}

export async function updateConnection(actor, id, { name, access }) {
  const connection = await load(id);
  // An app acts as the person who connected it, so only they decide what it may do.
  if (String(connection.userId) !== String(actor.userId))
    throw invalid('Only the person who connected this can change what it may do. You can disconnect it.');
  if (name !== undefined) {
    const called = cleanName(name);
    if (!called) throw invalid('Give the connection a name.');
    connection.name = called;
  }
  if (access !== undefined) connection.access = cleanAccess(access);
  await connection.save();
  return { ok: true };
}

export async function disconnect(id) {
  const connection = await load(id);
  connection.revokedAt = new Date();
  await connection.save();
  await AiToken.deleteMany({ connectionId: connection._id });
  return { ok: true };
}

export async function listActivity(id) {
  const connection = await load(id);
  const entries = await AiActivity.find({ connectionId: connection._id }).sort({ at: -1 }).limit(60).lean();
  return entries.map(({ _id, tool, kind, ok, summary, link, at }) => ({
    id: String(_id),
    tool,
    kind,
    ok,
    summary,
    link,
    at,
  }));
}
