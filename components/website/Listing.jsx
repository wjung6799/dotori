'use client';

import { useState } from 'react';

function Title({ item, as: Tag }) {
  return <Tag className="s-item-title">{item.href ? <a href={item.href}>{item.title}</a> : item.title}</Tag>;
}
const tone = (item) => (item.color ? { '--item': item.color, '--on-item': item.on } : undefined);

/** The rows of a list. Everything is in the page from the start; choosing a filter only hides rows. */
export function Listing({
  items,
  filters,
  filterStyle,
  layout,
  look,
  columns,
  lead,
  align,
  group,
  limit,
  heading,
  headings,
  legend,
  calendar,
  caps,
  label,
  foot,
  words,
}) {
  const [chosen, setChosen] = useState({});
  const matching = items.filter((item) =>
    filters.every((f) => !chosen[f.id] || item.choices[f.id]?.includes(chosen[f.id])),
  );
  const shown = limit ? matching.slice(0, limit) : matching;
  const offered = filters.filter((f) => f.options.length > 1);
  const variant = look === 'plain' ? undefined : look;
  const wide = columns ? { '--columns': columns } : undefined;
  const grouped = (group?.options ?? [''])
    .map((name) => ({
      name,
      color: group?.colors?.[name],
      items: group ? shown.filter((i) => i.choices[group.id]?.includes(name)) : shown,
    }))
    .filter((g) => g.items.length);
  const key = legend.length > 0 && (
    <ul className="s-key">
      {legend.map((each) => (
        <li key={each.label}>
          <span style={{ background: each.color }} />
          {each.label}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {offered.length > 0 && (
        <div className="s-filters">
          {offered.map((filter) =>
            filterStyle === 'menu' ? (
              <label key={filter.id} className="s-filter-menu">
                <span>{filter.label}</span>
                <select
                  value={chosen[filter.id] ?? ''}
                  onChange={(e) => setChosen({ ...chosen, [filter.id]: e.target.value })}
                >
                  <option value="">{words.all}</option>
                  {filter.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            ) : (
              <div key={filter.id} role="group" aria-label={filter.label} className="s-filter-buttons">
                {['', ...filter.options].map((o) => (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={(chosen[filter.id] ?? '') === o}
                    onClick={() => setChosen({ ...chosen, [filter.id]: o })}
                  >
                    {o || words.all}
                  </button>
                ))}
              </div>
            ),
          )}
        </div>
      )}
      <div aria-live="polite">
        {shown.length === 0 && <p className="s-empty">{items.length ? words.nothing : words.empty}</p>}
        {shown.length > 0 && layout === 'cards' && (
          <ul
            className="s-cards"
            data-look={variant}
            data-count={Math.min(shown.length, 3)}
            data-columns={columns || undefined}
            style={wide}
          >
            {shown.map((item, i) => (
              <li
                key={item.key}
                className="s-card"
                data-link={item.href ? '' : undefined}
                data-lead={(lead && i === 0) || undefined}
                style={tone(item)}
              >
                {item.picture && <div className="s-card-picture">{item.picture}</div>}
                {item.body}
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && layout === 'rows' && (
          <ul className="s-rows">
            {shown.map((item) => (
              <li key={item.key} data-link={item.href ? '' : undefined}>
                {item.picture && <div className="s-row-picture">{item.picture}</div>}
                <div>
                  <Title item={item} as="h3" />
                  {item.summary && <p>{item.summary}</p>}
                  {item.facts.length > 0 && (
                    <p className="s-row-facts">{item.facts.map((f) => f.value).join(' · ')}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && layout === 'table' && (
          <Table items={shown} look={variant} heading={heading} headings={headings} label={label} />
        )}
        {shown.length > 0 && layout === 'agenda' && (
          <div className="s-agenda" data-look={variant}>
            {grouped.map(({ name, items: inside }) => (
              <section key={name}>
                {name && <h3>{name}</h3>}
                <ul>
                  {inside.map((item) => (
                    <li key={item.key} style={tone(item)}>
                      <Title item={item} as="span" />
                      {item.facts.map((f) => (
                        <span key={f.label}>{f.value}</span>
                      ))}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {shown.length > 0 && layout === 'people' && (
          <ul className="s-people" data-look={variant} data-columns={columns || undefined} style={wide}>
            {shown.map((item) => (
              <li key={item.key} data-link={item.href ? '' : undefined}>
                {item.picture && <div className="s-person-picture">{item.picture}</div>}
                {item.body}
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && layout === 'posts' && (
          <ul className="s-posts" data-columns={columns || undefined} style={wide}>
            {shown.map((item) => (
              <li key={item.key} data-link={item.href ? '' : undefined}>
                {item.picture && <div className="s-post-picture">{item.picture}</div>}
                <div className="s-post-words">{item.body}</div>
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && layout === 'mentions' && (
          <ul className="s-mentions" data-align={align || undefined}>
            {shown.map((item) => (
              <li key={item.key}>
                {caps && <p className="s-caps">{caps}</p>}
                {item.body}
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && layout === 'lines' && (
          <div className="s-lines" data-look={variant}>
            {caps && <h2 className="s-lines-title">{caps}</h2>}
            <div className="s-lines-groups" data-columns={columns || undefined} style={wide}>
              {grouped.map(({ name, color, items: inside }) => (
                <section key={name} style={tone({ color })}>
                  {name && <h3>{name}</h3>}
                  <ul>
                    {inside.map((item) => (
                      <li key={item.key} style={tone(item)} data-dot={item.color ? '' : undefined}>
                        {item.body}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            {foot && <p className="s-list-foot">{foot}</p>}
          </div>
        )}
        {shown.length > 0 && layout === 'pairs' && (
          <dl className="s-pairs">
            {shown.map((item) => (
              <div key={item.key}>
                <dt>{item.title}</dt>
                <dd>{item.facts.map((f) => f.value).join(' · ')}</dd>
              </div>
            ))}
          </dl>
        )}
        {shown.length > 0 && layout === 'legend' && (
          <ul className="s-legend">
            {caps && <li className="s-legend-name">{caps}</li>}
            {shown.map((item) => (
              <li key={item.key}>
                {item.picture ??
                  (item.color && <span className="s-swatch" style={{ background: item.color }} />)}
                {[item.title, ...item.facts.map((f) => f.value)].join(' · ')}
              </li>
            ))}
          </ul>
        )}
        {shown.length > 0 && layout === 'calendar' && calendar && (
          <>
            {key}
            <Months items={shown} {...calendar} />
          </>
        )}
        {foot && layout !== 'lines' && <p className="s-list-foot">{foot}</p>}
      </div>
    </>
  );
}

const day = (year, month, date) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;

/** Months side by side. A row that covers a whole month colors its heading; any other row marks its days. */
function Months({ items, from, months, locale }) {
  const marked = items.filter((item) => !!item.days && !!item.color);
  const first = /^\d{4}-\d{2}$/.test(from)
    ? from
    : marked
        .map((item) => item.days[0])
        .sort()[0]
        ?.slice(0, 7);
  if (!first) return null;
  const [year, month] = first.split('-').map(Number);
  const utc = { timeZone: 'UTC' };
  const names = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', ...utc });
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long', ...utc });
  const short = new Intl.DateTimeFormat(locale, { weekday: 'short', ...utc });
  // The first of January 2023 was a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2023, 0, 1 + i))).map((d) => ({
    long: long.format(d),
    short: short.format(d).slice(0, locale.startsWith('en') ? 2 : 3),
  }));
  return (
    <ul className="s-months">
      {Array.from({ length: months }, (_, i) => new Date(Date.UTC(year, month - 1 + i, 1))).map((start) => {
        const [y, m] = [start.getUTCFullYear(), start.getUTCMonth()];
        const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        const covers = (item) => item.days[0] <= day(y, m, 1) && item.days[1] >= day(y, m, last);
        const cells = [
          ...Array(start.getUTCDay()).fill(null),
          ...Array.from({ length: last }, (_, d) => d + 1),
        ];
        while (cells.length % 7) cells.push(null);
        return (
          <li key={`${y}-${m}`} style={tone(marked.find(covers) ?? {})}>
            <table className="s-month">
              <caption>{names.format(start)}</caption>
              <thead>
                <tr>
                  {weekdays.map((w) => (
                    <th key={w.long} scope="col" abbr={w.long}>
                      {w.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: cells.length / 7 }, (_, week) => (
                  <tr key={week}>
                    {cells.slice(week * 7, week * 7 + 7).map((date, at) => {
                      const on = date
                        ? marked.filter(
                            (item) =>
                              !covers(item) &&
                              item.days[0] <= day(y, m, date) &&
                              item.days[1] >= day(y, m, date),
                          )
                        : [];
                      return (
                        <td
                          key={at}
                          data-mark={on.length ? '' : undefined}
                          style={on[0] && tone(on[0])}
                          title={on.map((item) => item.title).join(', ') || undefined}
                        >
                          {date}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </li>
        );
      })}
    </ul>
  );
}

function Table({ items, look, heading, headings, label }) {
  if (items.some((item) => item.cells)) {
    return (
      <div className="s-scroll s-table-box" tabIndex={0} role="region" aria-label={label}>
        <table className="s-table" data-look={look ?? 'fields'}>
          <thead>
            <tr>
              <th scope="col">{heading}</th>
              {headings.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.key}>
                <th scope="row" style={tone(item)} data-filled={item.color ? '' : undefined}>
                  <Title item={item} as="span" />
                </th>
                {(item.cells ?? []).map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const labels = [...new Set(items.flatMap((i) => i.facts.map((f) => f.label)))];
  return (
    <table className="s-table">
      <thead>
        <tr>
          <th scope="col" />
          {labels.map((l) => (
            <th key={l} scope="col">
              {l}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.key}>
            <th scope="row">
              <Title item={item} as="span" />
              {item.summary && <small>{item.summary}</small>}
            </th>
            {labels.map((l) => (
              <td key={l} data-label={l}>
                {item.facts.find((f) => f.label === l)?.value ?? ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
