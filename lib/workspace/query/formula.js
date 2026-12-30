/**
 * A small formula language: numbers, "text", {references}, + - * / %, comparisons, and/or/not and
 * a fixed list of functions. It is parsed into a tree and walked. There is no way to reach
 * JavaScript, the network or anything outside the values handed to it.
 */
import { addDays, addMonths, daysBetween, isDate, startOf, weekday } from './dates.js';

export class FormulaError extends Error {
  constructor(message, at) {
    super(message);
    this.at = at;
    this.name = 'FormulaError';
  }
}

export function spend(env, steps = 1) {
  env.budget.steps -= steps;
  if (env.budget.steps < 0) throw new BudgetError();
}
export class BudgetError extends Error {
  constructor() {
    super('This asks for too much work at once. Filter to fewer rows or remove calculations.');
    this.name = 'BudgetError';
  }
}

const isEmpty = (v) => v === null || v === '' || (Array.isArray(v) && v.length === 0);
const flat = (args) => args.flatMap((a) => (Array.isArray(a) ? flat(a) : [a]));
const single = (v) => (Array.isArray(v) ? (v.length ? single(v[0]) : null) : v);
export const cleanNumber = (n) => (Number.isFinite(n) ? Number(n.toPrecision(15)) : null);
export const toNumber = (v) => {
  const s = single(v);
  if (typeof s === 'number') return s;
  if (typeof s === 'boolean') return s ? 1 : 0;
  if (typeof s === 'string' && s.trim() && Number.isFinite(Number(s))) return Number(s);
  return null;
};
const toText = (v) =>
  flat([v])
    .filter((s) => s !== null)
    .join(', ');
const numbers = (args) =>
  flat(args)
    .map(toNumber)
    .filter((n) => n !== null);
const truthy = (v) => !isEmpty(v) && v !== false && v !== 0;
const dateOf = (v) => {
  const s = single(v);
  return isDate(s) ? s : null;
};

const total = (args) => cleanNumber(numbers(args).reduce((a, b) => a + b, 0));

export const FUNCTIONS = {
  if: { args: [3, 3], help: 'if(condition, then, otherwise)', run: ([c, a, b]) => (truthy(c) ? a : b) },
  coalesce: {
    args: [1, 10],
    help: 'The first value that is not empty',
    run: (args) => args.find((a) => !isEmpty(a)) ?? null,
  },
  empty: { args: [1, 1], help: 'True when there is no value', run: ([a]) => isEmpty(a) },
  sum: {
    args: [1, 20],
    help: 'Adds numbers, or the same field of every linked record: sum({invoices.total})',
    run: total,
  },
  avg: {
    args: [1, 20],
    help: 'Average',
    run: (args) =>
      numbers(args).length
        ? cleanNumber(numbers(args).reduce((a, b) => a + b, 0) / numbers(args).length)
        : null,
  },
  count: {
    args: [1, 20],
    help: 'How many values are not empty: count({students})',
    run: (args) => flat(args).filter((v) => v !== null && v !== '').length,
  },
  min: { args: [1, 20], help: 'Smallest number, or earliest date', run: (args) => extreme(args, -1) },
  max: { args: [1, 20], help: 'Largest number, or latest date', run: (args) => extreme(args, 1) },
  round: {
    args: [1, 2],
    help: 'round(number, decimals)',
    run: ([a, d]) =>
      map1(a, (n) => {
        const p = 10 ** Math.min(10, Math.max(0, toNumber(d ?? 0) ?? 0));
        return Math.round(Number((n * p).toPrecision(15))) / p;
      }),
  },
  floor: { args: [1, 1], help: 'Rounds down', run: ([a]) => map1(a, Math.floor) },
  ceil: { args: [1, 1], help: 'Rounds up', run: ([a]) => map1(a, Math.ceil) },
  abs: { args: [1, 1], help: 'Without its sign', run: ([a]) => map1(a, Math.abs) },
  concat: { args: [1, 20], help: 'Joins text', run: (args) => args.map(toText).join('').slice(0, 10_000) },
  lower: { args: [1, 1], help: 'Lower case', run: ([a]) => toText(a).toLowerCase() },
  upper: { args: [1, 1], help: 'Upper case', run: ([a]) => toText(a).toUpperCase() },
  length: { args: [1, 1], help: 'Number of characters', run: ([a]) => [...toText(a)].length },
  contains: {
    args: [2, 2],
    help: 'True when the first contains the second',
    run: ([a, b]) =>
      Array.isArray(a)
        ? flat(a).includes(single(b))
        : toText(a).toLowerCase().includes(toText(b).toLowerCase()),
  },
  today: { args: [0, 0], help: 'Today at the school', run: (_, env) => env.today },
  days_between: {
    args: [2, 2],
    help: 'Days from the first date to the second',
    run: ([a, b]) => (dateOf(a) && dateOf(b) ? daysBetween(dateOf(a), dateOf(b)) : null),
  },
  add_days: {
    args: [2, 2],
    help: 'add_days(date, number)',
    run: ([a, n]) =>
      dateOf(a) && toNumber(n) !== null && Math.abs(toNumber(n)) < 100_000
        ? addDays(dateOf(a), Math.round(toNumber(n)))
        : null,
  },
  add_months: {
    args: [2, 2],
    help: 'add_months(date, number)',
    run: ([a, n]) =>
      dateOf(a) && toNumber(n) !== null && Math.abs(toNumber(n)) < 12_000
        ? addMonths(dateOf(a), Math.round(toNumber(n)))
        : null,
  },
  start_of_week: {
    args: [1, 1],
    help: 'First day of that week',
    run: ([a], env) => (dateOf(a) ? startOf('week', dateOf(a), env.weekStart) : null),
  },
  start_of_month: {
    args: [1, 1],
    help: 'First day of that month',
    run: ([a], env) => (dateOf(a) ? startOf('month', dateOf(a), env.weekStart) : null),
  },
  year: {
    args: [1, 1],
    help: 'Year of a date',
    run: ([a]) => (dateOf(a) ? Number(dateOf(a).slice(0, 4)) : null),
  },
  month: {
    args: [1, 1],
    help: 'Month of a date, 1 to 12',
    run: ([a]) => (dateOf(a) ? Number(dateOf(a).slice(5, 7)) : null),
  },
  day: {
    args: [1, 1],
    help: 'Day of the month',
    run: ([a]) => (dateOf(a) ? Number(dateOf(a).slice(8, 10)) : null),
  },
  weekday: {
    args: [1, 1],
    help: '1 is Monday, 7 is Sunday',
    run: ([a]) => (dateOf(a) ? weekday(dateOf(a)) : null),
  },
};

function map1(value, run) {
  const n = toNumber(value);
  return n === null ? null : cleanNumber(run(n));
}

function extreme(args, sign) {
  const values = flat(args).filter((v) => v !== null && v !== '');
  const dates = values.filter(isDate);
  if (dates.length && dates.length === values.length)
    return dates.reduce((a, b) => (sign * (a < b ? -1 : 1) > 0 ? a : b));
  const list = numbers(args);
  return list.length ? list.reduce((a, b) => (sign > 0 ? Math.max(a, b) : Math.min(a, b))) : null;
}

const LEVELS = [['or'], ['and'], ['==', '!=', '<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
const TOKEN =
  /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\{([^{}]{1,200})\}|([A-Za-z_][A-Za-z0-9_]*)|(==|!=|<=|>=|&&|\|\||[-+*/%<>=!(),]))/y;
const MAX_NODES = 300;

export function parseFormula(source) {
  if (source.length > 4_000) throw new FormulaError('This formula is too long.', 0);

  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.trimEnd().length) {
    const from = TOKEN.lastIndex;
    const m = TOKEN.exec(source);
    if (!m) {
      const at = from + (/^\s*/.exec(source.slice(from))?.[0].length ?? 0);
      throw new FormulaError(
        source[at] === '{'
          ? 'A {reference} is not closed.'
          : source[at] === '"' || source[at] === "'"
            ? 'A text is not closed.'
            : `Unexpected "${source[at]}".`,
        at,
      );
    }
    const at = TOKEN.lastIndex - m[0].trimStart().length;
    if (m[1] !== undefined) tokens.push({ t: 'num', v: m[1], at });
    else if (m[2] !== undefined) tokens.push({ t: 'str', v: m[2].slice(1, -1).replace(/\\(.)/g, '$1'), at });
    else if (m[3] !== undefined) tokens.push({ t: 'ref', v: m[3].trim(), at });
    else if (m[4] !== undefined) tokens.push({ t: 'id', v: m[4], at });
    else tokens.push({ t: 'op', v: { '&&': 'and', '||': 'or', '=': '==', '!': 'not' }[m[5]] ?? m[5], at });
  }
  tokens.push({ t: 'end', v: '', at: source.length });
  let pos = 0;
  let nodes = 0;
  const make = (e) => {
    if (++nodes > MAX_NODES) throw new FormulaError('This formula is too complicated.', 0);
    return e;
  };
  const peek = () => tokens[pos];
  const isOp = (v) => (peek().t === 'op' || peek().t === 'id') && peek().v === v;
  const expect = (v) => {
    if (!isOp(v))
      throw new FormulaError(
        peek().t === 'end' ? `Expected "${v}" at the end.` : `Expected "${v}" but found "${peek().v}".`,
        peek().at,
      );
    pos++;
  };
  const binary = (depth, nest) => {
    if (nest > 60) throw new FormulaError('This formula is nested too deeply.', peek().at);
    const ops = LEVELS[depth];
    if (!ops) return unary(nest);
    let left = binary(depth + 1, nest);
    for (;;) {
      const op = ops.find((o) => isOp(o));
      if (!op) return left;
      pos++;
      left = make({ k: 'bin', op, a: left, b: binary(depth + 1, nest) });
    }
  };
  const unary = (nest) => {
    if (nest > 60) throw new FormulaError('This formula is nested too deeply.', peek().at);
    if (isOp('-') || isOp('not')) {
      const op = peek().v;
      pos++;
      return make({ k: 'un', op, a: unary(nest + 1) });
    }
    const token = peek();
    pos++;
    if (token.t === 'num') return make({ k: 'lit', v: Number(token.v) });
    if (token.t === 'str') return make({ k: 'lit', v: token.v });
    if (token.t === 'ref') return make({ k: 'ref', path: token.v, at: token.at });
    if (token.t === 'op' && token.v === '(') {
      const inner = binary(0, nest + 1);
      expect(')');
      return inner;
    }
    if (token.t === 'id') {
      if (token.v === 'true' || token.v === 'false') return make({ k: 'lit', v: token.v === 'true' });
      if (token.v === 'null') return make({ k: 'lit', v: null });
      const fn = Object.hasOwn(FUNCTIONS, token.v) ? FUNCTIONS[token.v] : undefined;
      if (!fn)
        throw new FormulaError(
          isCall(token)
            ? `There is no function "${token.v}". Use one of: ${Object.keys(FUNCTIONS).join(', ')}.`
            : `Write a reference in braces, like {${token.v}}, or text in quotes.`,
          token.at,
        );
      expect('(');
      const args = [];
      while (!isOp(')')) {
        args.push(binary(0, nest + 1));
        if (!isOp(',')) break;
        pos++;
      }
      expect(')');
      if (args.length < fn.args[0] || args.length > fn.args[1]) {
        throw new FormulaError(
          `${token.v} takes ${fn.args[0] === fn.args[1] ? fn.args[0] : `${fn.args[0]} to ${fn.args[1]}`} value${fn.args[1] === 1 ? '' : 's'}, not ${args.length}.`,
          token.at,
        );
      }
      return make({ k: 'call', fn: token.v, args, at: token.at });
    }
    throw new FormulaError(
      token.t === 'end' ? 'The formula ends too early.' : `Unexpected "${token.v}".`,
      token.at,
    );
  };
  const isCall = (_) => tokens[pos]?.v === '(';
  const result = binary(0, 0);
  if (peek().t !== 'end') throw new FormulaError(`Unexpected "${peek().v}".`, peek().at);
  return result;
}

export function refsOf(expr, out = []) {
  if (expr.k === 'ref') out.push({ path: expr.path, at: expr.at });
  else if (expr.k === 'un') refsOf(expr.a, out);
  else if (expr.k === 'bin') {
    refsOf(expr.a, out);
    refsOf(expr.b, out);
  } else if (expr.k === 'call') for (const arg of expr.args) refsOf(arg, out);
  return out;
}

/** Equal, without minding capitals: "paid" is "Paid". */
const alike = (a, b) =>
  typeof a === 'string' && typeof b === 'string' && !(isDate(a) && isDate(b))
    ? a.toLowerCase() === b.toLowerCase()
    : compare(a, b) === 0;

const compare = (a, b) => {
  if (a === null || b === null) return null;
  if (typeof a === 'string' && typeof b === 'string') {
    // A day and a moment on that day compare by the day.
    if (isDate(a) && isDate(b) && a.length !== b.length)
      return a.slice(0, 10) < b.slice(0, 10) ? -1 : a.slice(0, 10) > b.slice(0, 10) ? 1 : 0;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const [x, y] = [toNumber(a), toNumber(b)];
  return x === null || y === null ? null : x - y;
};

export function evaluate(expr, lookup, env) {
  spend(env);
  if (expr.k === 'lit') return expr.v;
  if (expr.k === 'ref') return lookup(expr.path);
  if (expr.k === 'un') {
    const a = evaluate(expr.a, lookup, env);
    return expr.op === 'not' ? !truthy(a) : map1(a, (n) => -n);
  }
  if (expr.k === 'call') {
    if (expr.fn === 'if')
      return evaluate(truthy(evaluate(expr.args[0], lookup, env)) ? expr.args[1] : expr.args[2], lookup, env);
    const args = expr.args.map((a) => evaluate(a, lookup, env));
    spend(
      env,
      args.reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0),
    );
    return FUNCTIONS[expr.fn].run(args, env);
  }
  const { op } = expr;
  const a = evaluate(expr.a, lookup, env);
  if (op === 'and') return truthy(a) && truthy(evaluate(expr.b, lookup, env));
  if (op === 'or') return truthy(a) || truthy(evaluate(expr.b, lookup, env));
  const b = evaluate(expr.b, lookup, env);
  if (op === '==' || op === '!=') {
    // A list equals a value when it holds it.
    const equal =
      Array.isArray(a) !== Array.isArray(b)
        ? flat([a]).some((x) => flat([b]).some((y) => alike(x, y))) || (isEmpty(a) && isEmpty(b))
        : isEmpty(a) || isEmpty(b)
          ? isEmpty(a) && isEmpty(b)
          : alike(single(a), single(b));
    return op === '==' ? equal : !equal;
  }
  if (op === '<' || op === '<=' || op === '>' || op === '>=') {
    const order = compare(single(a), single(b));
    if (order === null) return false;
    return op === '<' ? order < 0 : op === '<=' ? order <= 0 : op === '>' ? order > 0 : order >= 0;
  }
  const [x, y] = [toNumber(a), toNumber(b)];
  if (
    op === '+' &&
    x === null &&
    y === null &&
    (typeof a === 'string' || typeof b === 'string') &&
    !isEmpty(a) &&
    !isEmpty(b)
  )
    return `${toText(a)}${toText(b)}`.slice(0, 10_000);
  // An empty number counts as 0 when adding or subtracting. Multiplying or dividing by it gives nothing.
  if (op === '+' || op === '-')
    return x === null && y === null ? null : cleanNumber((x ?? 0) + (op === '+' ? 1 : -1) * (y ?? 0));
  if (x === null || y === null || ((op === '/' || op === '%') && y === 0)) return null;
  return cleanNumber(op === '*' ? x * y : op === '/' ? x / y : x % y);
}

/** Rewrites {references} in the text, keeping everything else exactly as written. */
export function rewriteRefs(source, rename) {
  return source.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\{([^{}]{1,200})\}/g, (whole, path) =>
    path === undefined ? whole : `{${rename(path.trim())}}`,
  );
}
