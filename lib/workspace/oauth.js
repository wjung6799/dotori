// Signing in with a Dotori office account from an AI app, so nobody has to copy a key. This is
// the small part of OAuth 2.1 that MCP clients use:
//
//   1. The app asks /mcp, is told where to sign in (/.well-known/…) and registers itself.
//   2. The person's browser opens /admin/connections/authorize, where they choose what to allow.
//   3. The app trades the one-time code for an access token (an hour) and a refresh token.
//
// Two rules keep a stranger from sending staff a tempting link and walking off with access: an app
// may only return to the addresses in APPS or to the person's own computer, and a code is worthless
// without the secret the app kept to itself (PKCE).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { OAuthError, OAuthErrorCode as Code } from '@modelcontextprotocol/server';
import dbConnect from '@/lib/db';
import AiConnection from '@/lib/models/AiConnection';
import AiToken from '@/lib/models/AiToken';
import User from '@/lib/models/User';
import { cleanAccess, disconnect, newSecret, sha256 } from './connections.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CODE_LIVES = 5 * MINUTE;
const ACCESS_LIVES = HOUR;
const REFRESH_LIVES = 60 * DAY; // without use; every use starts it again
// An answer can get lost on the way. For this long the same refresh token may be used again.
const REPEAT_WITHIN = 2 * MINUTE;

/** Web apps that may sign in. Anything else can connect with an access key instead. */
const APPS = { 'claude.ai': 'Claude', 'claude.com': 'Claude', 'chatgpt.com': 'ChatGPT' };
export const APP_HOSTS = Object.keys(APPS);
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/** The address people and apps use for this site, as the request came in. */
export function originOf(headers) {
  const host = headers.get('x-forwarded-host') ?? headers.get('host') ?? 'localhost';
  const local = LOOPBACK.includes(host.replace(/:\d+$/, ''));
  const scheme = headers.get('x-forwarded-proto')?.split(',')[0].trim() ?? (local ? 'http' : 'https');
  return `${scheme}://${host}`;
}
export const mcpUrl = (origin) => `${origin}/mcp`;

export const serverMetadata = (origin) => ({
  issuer: origin,
  authorization_endpoint: `${origin}/admin/connections/authorize`,
  token_endpoint: `${origin}/oauth/token`,
  registration_endpoint: `${origin}/oauth/register`,
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  authorization_response_iss_parameter_supported: true,
});

const readUrl = (text) => {
  try {
    return new URL(text);
  } catch {
    return null;
  }
};

/** Where an app wants people sent back to: its name for the screen, or null when it is not allowed. */
function returnPlace(uri) {
  const url = typeof uri === 'string' && uri.length <= 500 ? readUrl(uri) : null;
  if (!url || url.hash || url.username || url.password) return null;
  if (url.protocol === 'http:' && LOOPBACK.includes(url.hostname)) return 'this computer';
  return url.protocol === 'https:' && !url.port && Object.hasOwn(APPS, url.hostname) ? url.hostname : null;
}

/** Exactly the registered address. An app on the person's computer gets a new port every time. */
function sameReturn(registered, asked) {
  if (registered === asked) return true;
  const [a, b] = [readUrl(registered), readUrl(asked)];
  return Boolean(
    a &&
    b &&
    returnPlace(asked) === 'this computer' &&
    returnPlace(registered) === 'this computer' &&
    a.hostname === b.hostname &&
    a.pathname === b.pathname &&
    a.search === b.search,
  );
}

// ── Registering ──────────────────────────────────────────────────────────────
// Anyone may register, so nothing is stored: the id carries the name and return addresses, signed.

function sign(payload) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not set.');
  return createHmac('sha256', secret).update(`dotori-ai-client:${payload}`).digest('base64url');
}

const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a)), Buffer.from(String(b))];
  return x.length === y.length && timingSafeEqual(x, y);
};

export function registerClient(body) {
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10)
    throw new OAuthError(Code.InvalidRedirectUri, 'redirect_uris must list one to ten addresses.');
  if (!uris.every(returnPlace))
    throw new OAuthError(
      Code.InvalidRedirectUri,
      `Only ${APP_HOSTS.join(', ')} and apps on this computer (http://localhost) can sign in. For anything else, make an access key in Dotori under AI connections.`,
    );
  const name =
    typeof body.client_name === 'string' ? body.client_name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  const payload = Buffer.from(JSON.stringify({ name, uris })).toString('base64url');
  return {
    client_id: `${payload}.${sign(payload)}`,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...(name ? { client_name: name } : {}),
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
}

function readClient(clientId) {
  const [payload, signature, more] = String(clientId ?? '').split('.');
  if (!payload || !signature || more !== undefined || !same(signature, sign(payload))) return null;
  return JSON.parse(Buffer.from(payload, 'base64url').toString());
}

// ── Asking the person ────────────────────────────────────────────────────────

const backTo = (uri, params) => {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  return url.toString();
};

/**
 * Reads what an app put in the address of the consent page. `problem` is for the person, when
 * sending them back to the app would not be safe; `refuse` sends them back with an error.
 */
export function readRequest(params, origin) {
  const client = readClient(params.client_id);
  const place =
    client && client.uris.some((uri) => sameReturn(uri, params.redirect_uri))
      ? returnPlace(params.redirect_uri)
      : null;
  if (!place)
    return {
      problem:
        'This sign-in link is not complete, or it was changed on the way. Go back to your AI app and connect again.',
    };
  const { redirect_uri: redirectUri, state } = params;
  const refuse = (error, text) => ({
    refuse: backTo(redirectUri, { error, error_description: text, state, iss: origin }),
  });
  if (params.response_type !== 'code')
    return refuse('unsupported_response_type', 'Only response_type=code is supported.');
  if (params.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(params.code_challenge ?? ''))
    return refuse('invalid_request', 'A PKCE code_challenge with the method S256 is required.');
  if (params.resource && !sameResource(params.resource, origin))
    return refuse('invalid_target', `The resource must be ${mcpUrl(origin)}.`);
  return {
    request: {
      clientId: params.client_id,
      name: client.name || APPS[place] || 'AI app',
      place,
      redirectUri,
      state,
      challenge: params.code_challenge,
    },
  };
}

const sameResource = (resource, origin) =>
  [mcpUrl(origin), origin].includes(String(resource).replace(/\/$/, ''));

/** The person pressed Connect or Cancel. Returns the address to send their browser to. */
export async function answerRequest(actor, params, origin, { allow, access }) {
  const { request, refuse, problem } = readRequest(params, origin);
  if (!request) return { problem, redirect: refuse };
  const { redirectUri, state } = request;
  if (!allow)
    return {
      redirect: backTo(redirectUri, {
        error: 'access_denied',
        error_description: 'The person did not allow the connection.',
        state,
        iss: origin,
      }),
    };
  await dbConnect();
  const code = newSecret('dtc_');
  await AiToken.create({
    hash: sha256(code),
    kind: 'code',
    clientId: request.clientId,
    grant: {
      userId: String(actor.userId),
      name: request.name,
      place: request.place,
      redirectUri,
      challenge: request.challenge,
      access: cleanAccess(access),
    },
    expiresAt: new Date(Date.now() + CODE_LIVES),
  });
  return { redirect: backTo(redirectUri, { code, state, iss: origin }) };
}

// ── Tokens ───────────────────────────────────────────────────────────────────

const refused = (message) => new OAuthError(Code.InvalidGrant, message);

async function issue(connectionId, clientId) {
  const now = Date.now();
  const [access, refresh] = [newSecret('dta_'), newSecret('dtf_')];
  await AiToken.create([
    {
      hash: sha256(access),
      kind: 'access',
      clientId,
      connectionId,
      expiresAt: new Date(now + ACCESS_LIVES),
    },
    {
      hash: sha256(refresh),
      kind: 'refresh',
      clientId,
      connectionId,
      expiresAt: new Date(now + REFRESH_LIVES),
    },
  ]);
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_LIVES / 1000,
    refresh_token: refresh,
  };
}

/** Takes a code or refresh token out of use, or finds out that somebody already did. */
async function take(kind, secret, clientId) {
  const now = new Date();
  const hash = sha256(String(secret ?? ''));
  const taken = await AiToken.findOneAndUpdate(
    { hash, kind, clientId, usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { new: true },
  ).lean();
  if (taken) return taken;
  const used = await AiToken.findOne({ hash, kind, usedAt: { $ne: null } }).lean();
  if (kind === 'refresh' && used?.clientId === clientId && now - used.usedAt < REPEAT_WITHIN) return used;
  // The same secret in two hands means one of them stole it. Neither keeps access.
  if (used?.connectionId) await disconnect(String(used.connectionId)).catch(() => {});
  throw refused('This sign-in is no longer valid. Connect again.');
}

/** POST /oauth/token. `form` holds the fields the app sent. */
export async function exchange(form, origin) {
  await dbConnect();
  const clientId = String(form.client_id ?? '');
  if (!readClient(clientId)) throw new OAuthError(Code.InvalidClient, 'This app is not registered here.');
  if (form.resource && !sameResource(form.resource, origin))
    throw new OAuthError(Code.InvalidTarget, `The resource must be ${mcpUrl(origin)}.`);

  if (form.grant_type === 'authorization_code') {
    const code = await take('code', form.code, clientId);
    const { grant } = code;
    const proof = createHash('sha256')
      .update(String(form.code_verifier ?? ''))
      .digest('base64url');
    if (form.redirect_uri !== grant.redirectUri || !same(proof, grant.challenge))
      throw refused('This code was given to another app.');
    if (!(await User.exists({ _id: grant.userId, role: 'admin' })))
      throw refused('This person no longer has an office account.');
    const connection = await AiConnection.create({
      userId: grant.userId,
      name: grant.name,
      kind: 'app',
      returnsTo: grant.place,
      access: grant.access,
    });
    await AiToken.updateOne({ _id: code._id }, { $set: { connectionId: connection._id } });
    return issue(connection._id, clientId);
  }

  if (form.grant_type === 'refresh_token') {
    const { connectionId } = await take('refresh', form.refresh_token, clientId);
    const connection = await AiConnection.findOne({ _id: connectionId, revokedAt: null }).lean();
    if (!connection) throw refused('This app was disconnected. Connect again.');
    return issue(connection._id, clientId);
  }
  throw new OAuthError(Code.UnsupportedGrantType, 'Use authorization_code or refresh_token.');
}
