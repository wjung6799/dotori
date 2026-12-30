// Requests from the notes, dashboards and AI connections screens. Errors carry the code the
// server gave, so a screen can tell "somebody else changed this" from "you are offline".
export class ApiError extends Error {
  constructor(code, message, { status = 0, details = {} } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function api(path, { method = 'GET', body, form, keepalive, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api/admin/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: form ?? (body ? JSON.stringify(body) : undefined),
      keepalive,
      signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('offline', 'No connection. Check the internet and try again.');
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  if (response.status === 401 || response.status === 403) {
    const refused = typeof data?.error === 'object' ? data.error.message : '';
    throw new ApiError(
      refused ? 'forbidden' : 'signed_out',
      refused || 'You are signed out. Sign in again to go on.',
      { status: response.status },
    );
  }
  if (response.status === 413 && !data)
    throw new ApiError('too_large', 'This is too large to send.', { status: 413 });
  const {
    code = 'internal',
    message = 'Something went wrong on our side. Try again.',
    ...details
  } = typeof data?.error === 'object' ? data.error : {};
  throw new ApiError(code, message, { status: response.status, details });
}

/** "just now", "5 min ago", "3 h ago", then the date. */
export function ago(value, now = Date.now()) {
  const at = new Date(value);
  const minutes = Math.floor((now - at) / 60_000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const sameYear = at.getFullYear() === new Date(now).getFullYear();
  return at.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
