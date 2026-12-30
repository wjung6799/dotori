// Which child of a family a written name means.

const wordsOf = (name) =>
  String(name ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const within = (some, all) => some.every((word) => all.includes(word));

/**
 * Seats, sessions and bills carry the student's name as somebody typed it, not an id. Returns a
 * function that finds the student for such a name, or null. "Minjun" means the family's "Minjun Kim"
 * as long as only one of their children fits.
 */
export function studentFinder(students) {
  const known = students
    .map((student) => ({ student, words: wordsOf(student.name) }))
    .filter(({ words }) => words.length);
  return (name) => {
    const words = wordsOf(name);
    if (!words.length) return null;
    const close = known.filter((k) => within(words, k.words) || within(k.words, words));
    const same = close.filter((k) => k.words.length === words.length);
    if (same.length) return same[0].student;
    return close.length === 1 ? close[0].student : null;
  };
}
