// Ids of the parts of the website. Short, and readable enough to tell apart: pg_, sk_ (section),
// tb_ (table), cl_ (column), rw_ (row), ls_ (list), fd_ (field), fm_ (form), qf_ (question), mi_ (menu).
const LETTERS = '0123456789abcdefghijklmnopqrstuvwxyz';

export function newId(kind) {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${kind}_${Array.from(bytes, (b) => LETTERS[b % 36]).join('')}`;
}
