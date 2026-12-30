// A dashboard as plain text, so that an AI app can check what people will see.
import { COMPONENTS, partsOf } from './components.js';
import { columnOf, fill, showParam, showValue, titled } from './show.js';

/** The columns of its query that a part shows. */
export function columnsShown(part, query) {
  if (part.component === 'Table')
    return (part.columns ?? query.columns.map((c) => c.name)).map((c) =>
      typeof c === 'string'
        ? { field: c, label: titled(c) }
        : { field: c.field, label: c.label ?? titled(c.field) },
    );
  const fields = { ShareBar: ['label', 'value'], Agenda: ['date', 'label', 'detail'] }[part.component] ?? [
    'x',
    'series',
    'y',
  ];
  return [...new Set(fields.flatMap((key) => part[key] ?? []))].map((name) => ({
    field: name,
    label: titled(name),
  }));
}

export function dashboardWords({ layout }, data, rows = 12) {
  const say = (text) => fill(text, data);
  const lines = [];
  if (data.params.length)
    lines.push(`Controls: ${data.params.map((p) => `${p.label}: ${showParam(p)}`).join(' | ')}`);
  for (const { part } of partsOf(layout)) {
    const { component } = part;
    if (component === 'Grid') continue;
    if (component === 'Section') {
      lines.push(`\n## ${say(part.title)}`);
      if (part.note) lines.push(say(part.note));
      continue;
    }
    if (component === 'Text') {
      lines.push(say(part.text));
      continue;
    }
    const query = data.queries[part.data];
    if (query.issue) {
      lines.push(`${say(part.title ?? part.label)}: cannot be shown. ${query.issue.message}`);
      continue;
    }
    const show = (field, row = query.rows[0]) => showValue(row?.[field], columnOf(query, field)) || '–';
    if (component === 'Metric') {
      const compare = part.compare
        ? `, compared with ${show(part.compare)}${part.compareLabel ? ` (${say(part.compareLabel)})` : ''}`
        : '';
      lines.push(
        `${say(part.label)}: ${show(part.field)}${compare}${part.note ? `. ${say(part.note)}` : ''}`,
      );
      continue;
    }
    if (component === 'Progress') {
      lines.push(
        `${say(part.label)}: ${show(part.value)} of ${show(part.max)}${part.note ? `. ${say(part.note)}` : ''}`,
      );
      continue;
    }
    lines.push(
      `\n${component}${part.title ? ` "${say(part.title)}"` : ''}${part.note ? ` (${say(part.note)})` : ''}`,
    );
    if (!query.rows.length) {
      lines.push(say(part.empty ?? 'Nothing to show.'));
      continue;
    }
    const columns = columnsShown(part, query);
    lines.push(columns.map((c) => c.label).join(' | '));
    for (const row of query.rows.slice(0, rows))
      lines.push(columns.map((c) => show(c.field, row)).join(' | '));
    if (query.total > rows) lines.push(`… ${query.total} rows in all`);
  }
  return lines.join('\n').trim();
}

/** The guide's list of parts, written from the same list the check goes by. */
export const componentWords = () =>
  Object.entries(COMPONENTS)
    .map(([name, { help, children, props }]) => {
      const list = Object.entries(props).map(
        ([key, rule]) => `${key}${rule.required ? '' : '?'}: ${rule.help}`,
      );
      return `${name}: ${help}.\n${[...list, ...(children ? ['children: a list of parts'] : [])].map((l) => `  ${l}`).join('\n')}`;
    })
    .join('\n');
