// Two people change the website at the same time. Changes to different parts go together; a change to
// a part somebody else has changed since has to be made on what is there now.
const within = (a, b) => a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

/** What of `touched` was also changed in `since`: a list of { touched } where "*" stands for everything. */
export function overlapOf(touched, since) {
  const theirs = new Set(since.flatMap((v) => v.touched));
  return touched.filter((t) => theirs.has('*') || [...theirs].some((o) => within(t, o)));
}
