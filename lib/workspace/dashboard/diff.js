// What a person should look at before putting a new version of a dashboard live.
import { canonicalJson } from '../canonical.js';
import { parseFormula, refsOf } from '../query/formula.js';
import { nameOfPart, partsOf } from './components.js';
import { HOLE } from './show.js';

/** Everything that decides what a part shows: its queries, the queries those use, and the controls. */
function numbersOf(part, { params = {}, queries }) {
  const seen = new Set();
  const add = (name) => {
    if (seen.has(name) || !queries[name]) return;
    seen.add(name);
    for (const text of Object.values(queries[name].derive ?? {}))
      for (const { path } of refsOf(parseFormula(text))) if (path.includes('.')) add(path.split('.')[0]);
  };
  if (part.data) add(part.data);
  for (const value of Object.values(part))
    if (typeof value === 'string') for (const [, from] of value.matchAll(HOLE)) add(from);
  const used = [...seen].sort().map((name) => [name, queries[name]]);
  const text = JSON.stringify(used);
  const controls = Object.entries(params).filter(([name]) => text.includes(`"param":"${name}"`));
  return canonicalJson([used, controls]);
}

const flat = (definition) =>
  [...partsOf(definition.layout)].map(({ part, path }) => {
    const { children, ...own } = part;
    return { path, part, own: canonicalJson(own), numbers: numbersOf(part, definition), taken: false };
  });

/** A part as people are told about it. Values that are filled in later are left open. */
const called = (part) => {
  const name = nameOfPart(part).replace(HOLE, '…');
  return name.length > 80 ? `${name.slice(0, 79)}…` : name;
};

/**
 * Compares two dashboards part by part. `marks` maps the place of a part in the new one to 'added'
 * or 'changed'. A part keeps its identity by its name, or else by what it shows.
 */
export function diffDashboards(before, after) {
  const old = flat(before);
  const now = flat(after);
  const pairs = new Map();
  const match = (same) => {
    for (const part of now) {
      if (pairs.has(part)) continue;
      const found = old.find((o) => !o.taken && o.part.component === part.part.component && same(o, part));
      if (!found) continue;
      found.taken = true;
      pairs.set(part, found);
    }
  };
  match((a, b) => a.own === b.own && a.numbers === b.numbers);
  match((a, b) => nameOfPart(a.part) === nameOfPart(b.part));
  match((a, b) => a.part.data !== undefined && a.part.data === b.part.data);

  const marks = {};
  const added = [];
  const changed = [];
  // A Grid has no name of its own worth telling anyone about.
  const silent = (part) => part.component === 'Grid';
  for (const one of now) {
    const was = pairs.get(one);
    if (!was) {
      if (silent(one.part)) continue;
      marks[one.path] = 'added';
      added.push(called(one.part));
    } else if (!silent(one.part) && (was.own !== one.own || was.numbers !== one.numbers)) {
      marks[one.path] = 'changed';
      changed.push(called(one.part));
    }
  }
  const removed = old.filter((o) => !o.taken && !silent(o.part)).map((o) => called(o.part));
  const kept = now.filter((one) => pairs.has(one));
  const moved = kept.some(
    (one, i) => i > 0 && old.indexOf(pairs.get(one)) < old.indexOf(pairs.get(kept[i - 1])),
  );
  return { marks, added, changed, removed, moved };
}
