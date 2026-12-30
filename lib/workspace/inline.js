/**
 * Rich text inside a block. Stored in the editor's own shape; exchanged with AI clients as a small
 * Markdown subset: **bold**, *italic*, ~~strike~~, `code`, <u>underline</u> and [links](https://…).
 */

const TOGGLES = ['bold', 'italic', 'underline', 'strike', 'code'];
const COLORS = new Set([
  'default',
  'gray',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
]);

/** Links may point at the web, mail, phone or a page inside the app. Everything else is dropped. */
export function safeHref(href) {
  if (typeof href !== 'string') return null;
  const value = href.trim();
  if (/^\/(?![/\\])/.test(value) || value.startsWith('#')) return value;
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? value : null;
  } catch {
    return null;
  }
}

function cleanStyles(input) {
  const styles = {};
  if (!input || typeof input !== 'object') return styles;
  const source = input;
  for (const key of TOGGLES) if (source[key] === true) styles[key] = true;
  for (const key of ['textColor', 'backgroundColor']) {
    const value = source[key];
    if (typeof value === 'string' && value !== 'default' && COLORS.has(value)) styles[key] = value;
  }
  return styles;
}

const sameStyles = (a, b) =>
  a.bold === b.bold &&
  a.italic === b.italic &&
  a.underline === b.underline &&
  a.strike === b.strike &&
  a.code === b.code &&
  a.textColor === b.textColor &&
  a.backgroundColor === b.backgroundColor;

function pushText(out, text, styles) {
  if (!text) return;
  const last = out.at(-1);
  if (last && sameStyles(last.styles, styles)) last.text += text;
  else out.push({ type: 'text', text, styles });
}

export function normalizeInline(input) {
  if (typeof input === 'string')
    return input ? [{ type: 'text', text: input.normalize('NFC'), styles: {} }] : [];
  if (!Array.isArray(input)) return [];
  const out = [];
  const texts = (items) => {
    const result = [];
    if (typeof items === 'string') pushText(result, items.normalize('NFC'), {});
    else if (Array.isArray(items)) {
      for (const item of items) {
        if (item && typeof item === 'object' && item.type === 'text' && typeof item.text === 'string') {
          pushText(result, item.text.normalize('NFC'), cleanStyles(item.styles));
        }
      }
    }
    return result;
  };
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'link') {
      const content = texts(item.content);
      const href = safeHref(item.href);
      if (href && content.length) out.push({ type: 'link', href, content });
      else out.push(...content);
    } else {
      out.push(...texts([item]));
    }
  }
  return out;
}

export function inlineToPlain(content) {
  return content
    .map((item) => (item.type === 'link' ? item.content.map((c) => c.text).join('') : item.text))
    .join('');
}

const escapeMarkdown = (text) => text.replace(/[\\`*~[\]<]/g, (char) => `\\${char}`);

function styledToMarkdown({ text, styles }) {
  if (styles.code) return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``;
  const [, lead = '', core = '', tail = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [];
  if (!core) return text;
  let out = escapeMarkdown(core);
  if (styles.underline) out = `<u>${out}</u>`;
  if (styles.strike) out = `~~${out}~~`;
  if (styles.italic) out = `*${out}*`;
  if (styles.bold) out = `**${out}**`;
  return lead + out + tail;
}

export function inlineToMarkdown(content) {
  return content
    .map((item) =>
      item.type === 'link'
        ? `[${item.content.map(styledToMarkdown).join('')}](${item.href.replaceAll('(', '%28').replaceAll(')', '%29')})`
        : styledToMarkdown(item),
    )
    .join('');
}

/** Parses the Markdown subset. Unmatched markers stay as literal text, so nothing is ever lost. */
export function markdownToInline(source) {
  const text = source.normalize('NFC');
  const parse = (from, to, styles, allowLinks) => {
    const out = [];
    let buffer = '';
    const flush = () => {
      if (!buffer) return;
      const last = out.at(-1);
      if (last?.type === 'text' && sameStyles(last.styles, styles)) last.text += buffer;
      else out.push({ type: 'text', text: buffer, styles: { ...styles } });
      buffer = '';
    };
    const find = (marker, start) => {
      for (let i = start; i < to; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '`' && marker !== '`') {
          const close = text.indexOf('`', i + 1);
          if (close > 0 && close < to) i = close;
        } else if (text.startsWith(marker, i) && i + marker.length <= to) {
          if (marker[0] !== '*') return i;
          // Runs of stars: "**" and "*" only close on a run they can use up, with the inner pair first.
          let run = 1;
          while (i + run < to && text[i + run] === '*') run++;
          if (marker === '***' ? run >= 3 : marker === '**' ? run >= 2 : run % 2 === 1)
            return marker === '***' ? i : i + run - marker.length;
          i += run - 1;
        }
      }
      return -1;
    };
    let i = from;
    while (i < to) {
      const char = text[i];
      if (char === '\\' && i + 1 < to && /[\\`*~[\]<_]/.test(text[i + 1])) {
        buffer += text[i + 1];
        i += 2;
        continue;
      }
      if (char === '`') {
        const fence = text.startsWith('``', i) ? '``' : '`';
        const close = text.indexOf(fence, i + fence.length);
        if (close > i + fence.length - 1 && close + fence.length <= to && close > i + fence.length) {
          flush();
          let code = text.slice(i + fence.length, close);
          if (fence === '``') code = code.replace(/^ | $/g, '');
          out.push({ type: 'text', text: code, styles: { ...styles, code: true } });
          i = close + fence.length;
          continue;
        }
      }
      const pair = [
        ['***', '***', { bold: true, italic: true }],
        ['**', '**', { bold: true }],
        ['~~', '~~', { strike: true }],
        ['<u>', '</u>', { underline: true }],
        ['*', '*', { italic: true }],
      ].find(([open]) => text.startsWith(open, i));
      if (pair) {
        const [open, close, style] = pair;
        const start = i + open.length;
        const end = find(close, start);
        if (end > start && !/\s/.test(text[start]) && !/\s/.test(text[end - 1])) {
          flush();
          out.push(...parse(start, end, { ...styles, ...style }, allowLinks));
          i = end + close.length;
          continue;
        }
      }
      if (char === '[' && allowLinks) {
        const labelEnd = find(']', i + 1);
        if (labelEnd > i + 1 && text[labelEnd + 1] === '(') {
          const hrefEnd = text.indexOf(')', labelEnd + 2);
          const href = hrefEnd > 0 && hrefEnd < to ? safeHref(text.slice(labelEnd + 2, hrefEnd)) : null;
          if (href) {
            flush();
            out.push({ type: 'link', href, content: parse(i + 1, labelEnd, styles, false) });
            i = hrefEnd + 1;
            continue;
          }
        }
      }
      buffer += char;
      i++;
    }
    flush();
    return out;
  };
  return normalizeInline(parse(0, text.length, {}, true));
}
