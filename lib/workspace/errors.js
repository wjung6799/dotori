// Errors people and AI clients can act on: a code for programs, a sentence for the person, and the
// details needed to try again.
const STATUS = { invalid: 400, forbidden: 403, not_found: 404, version_conflict: 409, too_large: 413 };

export class WorkspaceError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'WorkspaceError';
    this.code = code;
    this.details = details;
    this.status = STATUS[code] ?? 400;
  }
}

export const invalid = (message, details) => new WorkspaceError('invalid', message, details);
/** What an AI app may not do, whatever its connection allows. */
export const forbiddenToAi = (what) => new WorkspaceError('forbidden', `Only a person can ${what}.`);
export const notFound = (what) =>
  new WorkspaceError('not_found', `This ${what} does not exist, or it was deleted for good.`);

/** The body every workspace route and tool answers with when something went wrong. */
export function errorBody(error) {
  if (error instanceof WorkspaceError) {
    return { status: error.status, error: { code: error.code, message: error.message, ...error.details } };
  }
  console.error('Workspace error:', error);
  return {
    status: 500,
    error: { code: 'internal', message: 'Something went wrong on our side. Try again.' },
  };
}
