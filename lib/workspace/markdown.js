// Markdown in and out of notes. AI clients think in Markdown, so they may send a whole note that way,
// and staff can copy a note out of the console into an email or a document.
import { fileIdFromUrl } from './blocks.js';
import { inlineToMarkdown } from './inline.js';

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const DIVIDER = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const CHECK = /^\[([ xX])\](?:\s+(.*))?$/;
const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const isRow = (line) => line !== undefined && line.includes('|');

const cellsOf = (line) =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replaceAll('\\|', '|'));
// A picture from somewhere else on the web is not loaded into a note; its link is kept.
const withoutImages = (text) => text.replace(/!\[([^\]]*)\]\(/g, (_, alt) => `[${alt || 'image'}](`);
const width = (space) => [...space].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);

/** Markdown → blocks in the shape AI clients use (see apiToBlock). Nothing is ever dropped. */
export function markdownToApi(markdown) {
  const lines = String(markdown).normalize('NFC').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  // The open list items, outermost first, so an indented item lands inside the one above it.
  let open = [];
  let i = 0;
  const startsBlock = (line, next) =>
    FENCE.test(line) ||
    HEADING.test(line) ||
    DIVIDER.test(line) ||
    QUOTE.test(line) ||
    ITEM.test(line) ||
    (isRow(line) && RULE.test(next ?? '') && isRow(next));

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const code = [];
      const inset = width(/^\s*/.exec(line)[0]);
      i++;
      while (
        i < lines.length &&
        !(lines[i].trim().startsWith(fence[1]) && !lines[i].trim().replaceAll(fence[1][0], ''))
      ) {
        code.push(lines[i].slice(Math.min(inset, /^\s*/.exec(lines[i])[0].length)));
        i++;
      }
      i++;
      const holder = inset && open.length ? (open.at(-1).block.children ??= []) : ((open = []), out);
      holder.push({ type: 'code', text: code.join('\n'), ...(fence[2] ? { language: fence[2] } : {}) });
      continue;
    }
    const item = ITEM.exec(line);
    // "---" and "* * *" look like list items but are lines across the page.
    if (item && !DIVIDER.test(line)) {
      const inset = width(item[1]);
      while (open.length && open.at(-1).inset >= inset) open.pop();
      const check = CHECK.exec(item[3]);
      const block = check
        ? { type: 'check_list_item', checked: check[1] !== ' ', text: withoutImages(check[2] ?? '') }
        : {
            type: /\d/.test(item[2]) ? 'numbered_list_item' : 'bulleted_list_item',
            text: withoutImages(item[3]),
          };
      (open.length ? (open.at(-1).block.children ??= []) : out).push(block);
      open.push({ inset, block });
      i++;
      // Lines that carry on the same item.
      while (
        i < lines.length &&
        lines[i].trim() &&
        /^\s/.test(lines[i]) &&
        !startsBlock(lines[i], lines[i + 1])
      )
        block.text += `\n${withoutImages(lines[i++].trim())}`;
      continue;
    }
    open = [];
    const heading = HEADING.exec(line);
    if (heading) {
      out.push({ type: 'heading', level: Math.min(3, heading[1].length), text: withoutImages(heading[2]) });
      i++;
    } else if (DIVIDER.test(line)) {
      out.push({ type: 'divider' });
      i++;
    } else if (QUOTE.test(line)) {
      const text = [];
      while (i < lines.length && QUOTE.test(lines[i])) text.push(QUOTE.exec(lines[i++])[1]);
      out.push({ type: 'quote', text: withoutImages(text.join('\n').trim()) });
    } else if (isRow(line) && isRow(lines[i + 1]) && RULE.test(lines[i + 1])) {
      const rows = [cellsOf(line)];
      i += 2;
      while (i < lines.length && lines[i].trim() && isRow(lines[i])) rows.push(cellsOf(lines[i++]));
      out.push({ type: 'table', header: true, rows });
    } else {
      const text = [line.trim()];
      i++;
      while (i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1]))
        text.push(lines[i++].trim());
      out.push({ type: 'paragraph', text: withoutImages(text.join('\n')) });
    }
  }
  return out;
}

/**
 * Blocks → Markdown. `links` says how to write what Markdown has no word for:
 * { note: (id) => ({ title, url }), dashboard: (id) => ({ title, url }) }.
 */
export function blocksToMarkdown(blocks, links = {}) {
  const LIST = { bulletListItem: '-', numberedListItem: '1.', checkListItem: '-', toggleListItem: '-' };
  const link = (kind, id) => {
    const found = links[kind]?.(id);
    return found ? `[${found.title || 'Untitled'}](${found.url})` : `[${kind}]`;
  };
  const render = (list, inset) => {
    const parts = [];
    let number = 0;
    for (const [at, block] of list.entries()) {
      number = block.type === 'numberedListItem' ? number + 1 : 0;
      const text = Array.isArray(block.content) ? inlineToMarkdown(block.content) : '';
      const pad = ' '.repeat(inset);
      let body;
      if (LIST[block.type]) {
        const mark = number ? `${number}.` : LIST[block.type];
        const box = block.type === 'checkListItem' ? `[${block.props.checked ? 'x' : ' '}] ` : '';
        body = `${pad}${mark} ${box}${text.replaceAll('\n', `\n${pad}  `)}`;
      } else if (block.type === 'heading') body = `${'#'.repeat(block.props.level)} ${text}`;
      else if (block.type === 'quote')
        body = text
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
      else if (block.type === 'codeBlock')
        body = `\`\`\`${block.props.language ?? ''}\n${block.content}\n\`\`\``;
      else if (block.type === 'divider') body = '---';
      else if (block.type === 'table') {
        const rows = block.content.rows.map((row) =>
          row.cells.map((c) => inlineToMarkdown(c.content).replaceAll('|', '\\|').replaceAll('\n', ' ')),
        );
        const line = (cells) => `| ${cells.join(' | ')} |`;
        body = [line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n');
      } else if (block.type === 'noteLink') body = link('note', block.props.noteId);
      else if (block.type === 'dashboard') body = link('dashboard', block.props.dashboardId);
      else if (block.type === 'image' || block.type === 'file') {
        if (!fileIdFromUrl(block.props.url)) continue;
        body = `[${block.type === 'image' ? 'Image' : 'File'}: ${block.props.caption || block.props.name || 'no name'}]`;
      } else body = text;
      const inner = block.children.length ? render(block.children, LIST[block.type] ? inset + 4 : inset) : '';
      const previous = list[at - 1];
      // Items of one list stay together; everything else is separated by a blank line.
      const tight = previous && LIST[block.type] && LIST[previous.type] === LIST[block.type];
      parts.push(
        `${at === 0 ? '' : tight ? '\n' : '\n\n'}${body}${inner ? `${LIST[block.type] ? '\n' : '\n\n'}${inner}` : ''}`,
      );
    }
    return parts.join('');
  };
  return render(blocks, 0);
}
