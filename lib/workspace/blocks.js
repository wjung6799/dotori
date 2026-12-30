// The body of a note is a list of blocks: { id, type, props, content, children }. This is the shape
// the editor reads and the database stores. Everything that enters, from the browser or from an AI
// client, goes through normalizeBlocks first.
//
// No server-only imports: the browser uses this file too, to merge edits.
import { canonicalJson } from './canonical.js';
import { inlineToMarkdown, inlineToPlain, markdownToInline, normalizeInline } from './inline.js';

const TEXT_PROPS = { textColor: 'color', backgroundColor: 'color', textAlignment: 'align' };

export const BLOCK_TYPES = {
  paragraph: { api: 'paragraph', content: 'inline', props: TEXT_PROPS },
  heading: { api: 'heading', content: 'inline', props: { ...TEXT_PROPS, level: [1, 2, 3] } },
  bulletListItem: { api: 'bulleted_list_item', content: 'inline', props: TEXT_PROPS },
  numberedListItem: { api: 'numbered_list_item', content: 'inline', props: TEXT_PROPS },
  checkListItem: { api: 'check_list_item', content: 'inline', props: { ...TEXT_PROPS, checked: 'boolean' } },
  toggleListItem: { api: 'toggle', content: 'inline', props: TEXT_PROPS },
  quote: { api: 'quote', content: 'inline', props: { textColor: 'color', backgroundColor: 'color' } },
  codeBlock: { api: 'code', content: 'plain', props: { language: 'string' } },
  divider: { api: 'divider', content: 'none', props: {} },
  image: {
    api: 'image',
    content: 'none',
    props: { url: 'file', name: 'string', caption: 'string', previewWidth: 'number', textAlignment: 'align' },
  },
  file: { api: 'file', content: 'none', props: { url: 'file', name: 'string', caption: 'string' } },
  table: { api: 'table', content: 'table', props: {} },
  noteLink: { api: 'note_link', content: 'none', props: { noteId: 'string' } },
  dashboard: { api: 'dashboard', content: 'none', props: { dashboardId: 'string' } },
};

export const API_BLOCK_TYPES = Object.values(BLOCK_TYPES).map((t) => t.api);
const BY_API_NAME = new Map(Object.entries(BLOCK_TYPES).map(([type, spec]) => [spec.api, type]));

export const MAX_BLOCKS = 5_000;
const MAX_DEPTH = 12;
const MAX_CELLS = 5_000;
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

export class BlockError extends Error {}

export const fileUrl = (fileId) => `file:${fileId}`;
export const fileIdFromUrl = (url) =>
  typeof url === 'string' && url.startsWith('file:') ? url.slice(5) : null;

function cleanProp(rule, value) {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(rule)) return rule.includes(value) ? value : undefined;
  switch (rule) {
    case 'string':
      return typeof value === 'string' ? value.slice(0, 2_000).normalize('NFC') : undefined;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'color':
      return typeof value === 'string' && value !== 'default' && COLORS.has(value) ? value : undefined;
    case 'align':
      return value === 'center' || value === 'right' ? value : undefined;
    case 'file':
      // Only our own files. External image URLs would leak page views to other sites.
      return fileIdFromUrl(value) ? value : undefined;
  }
  return undefined;
}

const cell = (content, props = {}) => {
  const kept = {};
  for (const name of ['colspan', 'rowspan'])
    if (Number.isInteger(props[name]) && props[name] > 1) kept[name] = props[name];
  for (const [name, rule] of Object.entries(TEXT_PROPS)) {
    const value = cleanProp(rule, props[name]);
    if (value !== undefined) kept[name] = value;
  }
  return { type: 'tableCell', content: normalizeInline(content), props: kept };
};

/** A table keeps rows of cells, each holding rich text. Short rows are filled up to the widest one. */
function normalizeTable(input) {
  const source = input && typeof input === 'object' ? input : {};
  const rows = (Array.isArray(source.rows) ? source.rows : [])
    .map((row) =>
      (Array.isArray(row?.cells) ? row.cells : []).map((c) =>
        c && typeof c === 'object' && !Array.isArray(c) && c.type === 'tableCell'
          ? cell(c.content, c.props)
          : cell(c),
      ),
    )
    .filter((cells) => cells.length);
  if (!rows.length) rows.push([cell('')]);
  if (rows.reduce((n, cells) => n + cells.length, 0) > MAX_CELLS)
    throw new BlockError(`A table can hold at most ${MAX_CELLS} cells.`);
  // A cell spanning several columns or rows leaves its row shorter on purpose.
  const spans = rows.some((cells) => cells.some((c) => c.props.colspan || c.props.rowspan));
  const width = Math.max(...rows.map((cells) => cells.length));
  if (!spans) for (const cells of rows) while (cells.length < width) cells.push(cell(''));
  const widths = Array.isArray(source.columnWidths) ? source.columnWidths : [];
  return {
    type: 'tableContent',
    // null, not undefined: undefined does not survive JSON or the database.
    columnWidths: Array.from({ length: width }, (_, i) =>
      Number.isFinite(widths[i]) && widths[i] > 0 ? Math.round(widths[i]) : null,
    ),
    headerRows: source.headerRows === 1 ? 1 : 0,
    headerCols: source.headerCols === 1 ? 1 : 0,
    rows: rows.map((cells) => ({ cells })),
  };
}

/** Turns untrusted editor or API input into blocks we are willing to store. */
export function normalizeBlocks(input, { newId }) {
  if (!Array.isArray(input)) throw new BlockError('Blocks must be a list.');
  const seen = new Set();
  let count = 0;
  const visit = (items, depth) => {
    if (depth > MAX_DEPTH) throw new BlockError(`Blocks can be nested at most ${MAX_DEPTH} levels deep.`);
    return items.map((raw) => {
      if (++count > MAX_BLOCKS) throw new BlockError(`A note can hold at most ${MAX_BLOCKS} blocks.`);
      if (!raw || typeof raw !== 'object') throw new BlockError('Every block must be an object.');
      const item = raw;
      const type = item.type;
      const spec = Object.hasOwn(BLOCK_TYPES, type) ? BLOCK_TYPES[type] : undefined;
      if (!spec) throw new BlockError(`Unknown block type "${String(item.type)}".`);
      let id = typeof item.id === 'string' && /^[\w-]{1,80}$/.test(item.id) ? item.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      const props = {};
      const source = item.props ?? {};
      for (const [name, rule] of Object.entries(spec.props)) {
        const value = cleanProp(rule, source[name]);
        if (value !== undefined) props[name] = value;
      }
      if (type === 'heading' && props.level === undefined) props.level = 1;
      const block = {
        id,
        type,
        props,
        children: Array.isArray(item.children) ? visit(item.children, depth + 1) : [],
      };
      if (spec.content === 'inline') block.content = normalizeInline(item.content);
      if (spec.content === 'plain') {
        block.content = (
          typeof item.content === 'string' ? item.content : inlineToPlain(normalizeInline(item.content))
        ).normalize('NFC');
      }
      if (spec.content === 'table') block.content = normalizeTable(item.content);
      return block;
    });
  };
  return visit(input, 0);
}

/** The editor always keeps an empty last line. It carries nothing, so it is not stored. */
export function trimTrailingEmpty(blocks) {
  let end = blocks.length;
  while (end > 0) {
    const last = blocks[end - 1];
    const empty =
      last.type === 'paragraph' &&
      !last.children.length &&
      Array.isArray(last.content) &&
      !last.content.length;
    if (!empty) break;
    end--;
  }
  return end === blocks.length ? blocks : blocks.slice(0, end);
}

export function* walk(blocks, parentId = null) {
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    yield { block, parentId, index, siblings: blocks };
    yield* walk(block.children, block.id);
  }
}

export function findBlock(blocks, id) {
  for (const entry of walk(blocks)) if (entry.block.id === id) return entry;
  return undefined;
}

export function blockText(block) {
  const { content, props } = block;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return inlineToPlain(content);
  if (content?.rows)
    return content.rows.map((row) => row.cells.map((c) => inlineToPlain(c.content)).join(' | ')).join('\n');
  return String(props.caption ?? '');
}

export function blocksToPlainText(blocks) {
  return [...walk(blocks)]
    .map(({ block }) => blockText(block))
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------------------------
// The shape AI clients read and write

export function blockToApi(block) {
  const out = { id: block.id, type: BLOCK_TYPES[block.type].api };
  const { props, content } = block;
  if (typeof content === 'string') out.text = content;
  else if (Array.isArray(content)) out.text = inlineToMarkdown(content);
  if (block.type === 'heading') out.level = Number(props.level);
  if (block.type === 'checkListItem') out.checked = props.checked === true;
  if (block.type === 'codeBlock' && props.language) out.language = String(props.language);
  if (block.type === 'image' || block.type === 'file') {
    const fileId = fileIdFromUrl(props.url);
    if (fileId) out.file_id = fileId;
    if (props.caption) out.caption = String(props.caption);
  }
  if (block.type === 'table') {
    out.rows = content.rows.map((row) => row.cells.map((c) => inlineToMarkdown(c.content)));
    out.header = content.headerRows === 1;
  }
  if (block.type === 'noteLink') out.note_id = String(props.noteId ?? '');
  if (block.type === 'dashboard') out.dashboard_id = String(props.dashboardId ?? '');
  if (block.children.length) out.children = block.children.map(blockToApi);
  return out;
}

/** Maps API input onto a stored block. With `existing`, fields that are not given keep their value. */
export function apiToBlock(input, existing) {
  const type =
    BY_API_NAME.get(input.type) ?? (Object.hasOwn(BLOCK_TYPES, input.type) ? input.type : undefined);
  if (!type)
    throw new BlockError(`Unknown block type "${input.type}". Use one of: ${API_BLOCK_TYPES.join(', ')}.`);
  const spec = BLOCK_TYPES[type];
  const props = existing ? { ...existing.props } : {};
  if (input.level !== undefined) props.level = input.level;
  if (input.checked !== undefined) props.checked = input.checked;
  if (input.language !== undefined) props.language = input.language;
  if (input.file_id !== undefined) props.url = fileUrl(input.file_id);
  if (input.caption !== undefined) props.caption = input.caption;
  if (input.note_id !== undefined) props.noteId = input.note_id;
  if (input.dashboard_id !== undefined) props.dashboardId = input.dashboard_id;
  let content = existing?.content;
  if (spec.content === 'table') {
    const before = existing?.type === 'table' ? existing.content : undefined;
    content = {
      ...before,
      headerRows: input.header === undefined ? (before?.headerRows ?? 1) : input.header ? 1 : 0,
      rows: input.rows
        ? input.rows.map((cells) => ({ cells: cells.map((text) => markdownToInline(String(text))) }))
        : before?.rows,
    };
  } else if (input.text !== undefined)
    content = spec.content === 'plain' ? input.text : markdownToInline(input.text);
  else if (existing?.type === 'table') content = blockText(existing);
  return {
    id: existing?.id ?? input.id,
    type,
    props,
    content,
    children: input.children ? input.children.map((child) => apiToBlock(child)) : (existing?.children ?? []),
  };
}

// ---------------------------------------------------------------------------------------------
// Three-way merge, used when two people (or a person and an AI) edited the same version

const ownFields = (block) => canonicalJson([block.type, block.props, block.content ?? null]);

function indexBlocks(blocks) {
  const map = new Map();
  for (const { block, parentId, index, siblings } of walk(blocks)) {
    map.set(block.id, {
      block,
      own: ownFields(block),
      parentId,
      previousId: siblings[index - 1]?.id ?? null,
    });
  }
  return map;
}

/** Applies what changed from `base` to `ours` on top of `theirs`. */
export function mergeBlocks(base, ours, theirs) {
  const baseIndex = indexBlocks(base);
  const oursIndex = indexBlocks(ours);
  const theirsIndex = indexBlocks(theirs);
  const result = structuredClone(theirs);
  const conflicts = new Set();

  const siblingsOf = (parentId) => (parentId === null ? result : findBlock(result, parentId)?.block.children);
  const insertAfter = (block, { parentId, previousId }) => {
    const siblings = siblingsOf(parentId) ?? result;
    let anchor = previousId;
    while (anchor && !siblings.some((b) => b.id === anchor))
      anchor = oursIndex.get(anchor)?.previousId ?? null;
    siblings.splice(anchor ? siblings.findIndex((b) => b.id === anchor) + 1 : 0, 0, block);
  };

  for (const [id, mine] of oursIndex) {
    const before = baseIndex.get(id);
    const other = theirsIndex.get(id);
    if (!before) {
      if (!other) insertAfter({ ...structuredClone(mine.block), children: [] }, mine);
      continue;
    }
    const edited = mine.own !== before.own;
    if (!other) {
      if (edited) conflicts.add(id);
      continue;
    }
    if (edited) {
      if (other.own !== before.own && other.own !== mine.own) {
        conflicts.add(id);
      } else {
        const target = findBlock(result, id);
        if (target) {
          const copy = structuredClone(mine.block);
          target.block.type = copy.type;
          target.block.props = copy.props;
          target.block.content = copy.content;
        }
      }
    }
    const reparented = mine.parentId !== before.parentId;
    const reordered =
      mine.previousId !== before.previousId &&
      (mine.previousId === null || baseIndex.has(mine.previousId)) &&
      (before.previousId === null || oursIndex.has(before.previousId));
    if (reparented || reordered) {
      const current = findBlock(result, id);
      const insideItself = mine.parentId && current && findBlock(current.block.children, mine.parentId);
      if (current && !insideItself) {
        current.siblings.splice(current.index, 1);
        insertAfter(current.block, mine);
      }
    }
  }
  for (const [id, before] of baseIndex) {
    if (oursIndex.has(id)) continue;
    const other = theirsIndex.get(id);
    if (!other) continue;
    if (other.own !== before.own) {
      conflicts.add(id);
      continue;
    }
    const target = findBlock(result, id);
    if (target)
      target.siblings.splice(
        target.index,
        1,
        ...target.block.children.filter((child) => !baseIndex.has(child.id) || oursIndex.has(child.id)),
      );
  }
  return { blocks: result, conflicts: [...conflicts] };
}

/** Which blocks differ between two versions, for "what changed" summaries. */
export function diffBlocks(before, after) {
  const a = indexBlocks(before);
  const b = indexBlocks(after);
  return {
    added: [...b.keys()].filter((id) => !a.has(id)),
    removed: [...a.keys()].filter((id) => !b.has(id)),
    changed: [...b].filter(([id, entry]) => a.has(id) && a.get(id).own !== entry.own).map(([id]) => id),
  };
}
