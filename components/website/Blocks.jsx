// The sections of a page. `scene` is what they share: the website, the page (`view`), where it is
// mounted (`base`), what comes live from the console (`live`), whether forms may send (`sends`), and
// whether this is the frame of the editor (`editing`).
import { encodePath, entryPath } from '@/lib/website/model';
import { LANGUAGE_NAMES, stringsFor } from '@/lib/website/strings';
import { Booking } from './Booking';
import { readableOn } from './color';
import { Compare } from './Compare';
import { InquiryForm } from './InquiryForm';
import { Listing } from './Listing';
import { Picture } from './Picture';
import { Reviews } from './Reviews';
import { InlineText, outside, RichText, siteHref } from './Text';
import { Timetable } from './Timetable';

const str = (value) => (typeof value === 'string' ? value : '');
const pic = (scene, id) => (typeof id === 'string' ? scene.site.images[id] : undefined);

export function SiteLinkButton({ link, base, variant }) {
  const { label, href } = link ?? {};
  if (!label || !href) return null;
  return (
    <a
      className={variant === 'link' ? 's-link' : 's-button'}
      data-variant={variant === 'outline' ? variant : undefined}
      href={siteHref(base, href)}
      {...outside(href)}
    >
      {label}
    </a>
  );
}

const Missing = ({ children }) => <div className="s-missing">{children}</div>;
function SectionTitle({ block, base }) {
  if (!block.props.title && !block.props.text) return null;
  return (
    <header className="s-section-head">
      {str(block.props.title) && (
        <h2>
          {str(block.props.title)}
          {str(block.props.aside) && <span className="s-aside"> · {str(block.props.aside)}</span>}
        </h2>
      )}
      <RichText source={block.props.text} base={base} />
    </header>
  );
}

/** The same page in its other languages. */
function Versions({ scene }) {
  const { versions, language } = scene.view;
  if (!versions || versions.length < 2) return null;
  return (
    <nav className="s-versions" aria-label={stringsFor(language).language}>
      <ul>
        {versions.map((v) => (
          <li key={v.language}>
            <a
              href={siteHref(scene.base, v.href)}
              lang={v.language}
              hrefLang={v.language}
              aria-current={v.language === language ? 'page' : undefined}
            >
              {LANGUAGE_NAMES[v.language]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Layouts that are made of a photo. Without one they show the words alone. */
const NEEDS_PHOTO = new Set(['cover', 'split']);

function Hero({ block, scene, first }) {
  const { props } = block;
  const image = pic(scene, props.photo);
  const wish = str(props.layout) || 'cover';
  const layout = !image && NEEDS_PHOTO.has(wish) ? 'plain' : wish;
  const Tag = first ? 'h1' : 'h2';
  const picture = image && (
    <div className="s-hero-picture">
      <Picture
        image={image}
        sizes={
          layout === 'split'
            ? '(min-width: 800px) 58vw, 100vw'
            : layout === 'title'
              ? '160px'
              : layout === 'center'
                ? '(min-width: 900px) 600px, 68vw'
                : '100vw'
        }
        eager={first}
      />
    </div>
  );
  return (
    <div
      className="s-hero"
      data-layout={layout}
      data-align={
        layout === 'box'
          ? str(props.align) || 'left'
          : layout === 'title'
            ? str(props.align) || 'center'
            : undefined
      }
    >
      {layout !== 'center' && picture}
      <div className="s-hero-words">
        {str(props.eyebrow) && <p className="s-eyebrow">{str(props.eyebrow)}</p>}
        <Tag>
          {str(props.title)
            .split('\n')
            .flatMap((line, i) => [i > 0 && <br key={`b${i}`} />, line])}
        </Tag>
        {first && <Versions scene={scene} />}
        {str(props.tagline) && <p className="s-tagline">{str(props.tagline)}</p>}
        <RichText source={props.text} base={scene.base} />
        <div className="s-actions">
          <SiteLinkButton link={props.button} base={scene.base} />
          <SiteLinkButton link={props.second} base={scene.base} variant="outline" />
        </div>
        {layout === 'center' && picture}
      </div>
      {scene.editing && !image && NEEDS_PHOTO.has(wish) && <Missing>No photo yet</Missing>}
    </div>
  );
}

/** Looks of a text that put it, and the sections joined to it, in a box. */
const BOXES = new Set(['box', 'card']);

function TextBlock({ block, scene, first }) {
  const { props } = block;
  // A page that opens with a titled text has its main heading there.
  const Title = first ? 'h1' : 'h2';
  return (
    <div
      data-width={str(props.width) || 'narrow'}
      data-align={str(props.align) || undefined}
      className="s-prose"
    >
      {str(props.badge) && BOXES.has(str(props.look)) && <p className="s-badge">{str(props.badge)}</p>}
      {str(props.title) && (
        <Title className="s-prose-title">
          {str(props.title)}
          {str(props.aside) && <span className="s-aside"> · {str(props.aside)}</span>}
        </Title>
      )}
      {pic(scene, props.photo) && (
        <Picture image={pic(scene, props.photo)} sizes="160px" className="s-round" />
      )}
      <RichText source={props.body} base={scene.base} />
    </div>
  );
}

function ImageBlock({ block, scene }) {
  return (
    <figure className="s-figure" data-size={str(block.props.size) || 'normal'}>
      {str(block.props.title) && <h2 className="s-prose-title">{str(block.props.title)}</h2>}
      <Picture image={pic(scene, block.props.photo)} sizes="(min-width: 1200px) 1120px, 100vw" />
      {str(block.props.caption) && <figcaption>{str(block.props.caption)}</figcaption>}
    </figure>
  );
}

function Gallery({ block, scene }) {
  const ids = block.props.photos ?? [];
  const columns = Math.min(Number(block.props.columns ?? 3), Math.max(ids.length, 1));
  return (
    <>
      <SectionTitle block={block} base={scene.base} />
      <ul className="s-gallery" style={{ '--columns': columns }}>
        {ids.map((id) => (
          <li key={id}>
            <Picture
              image={pic(scene, id)}
              sizes={`(min-width: 700px) ${Math.round(100 / columns)}vw, 50vw`}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function CompareBlock({ block, scene, words }) {
  const { props } = block;
  const [before, after] = [pic(scene, props.before), pic(scene, props.after)];
  if (!before || !after) return null;
  const labels = [str(props.beforeLabel) || words.before, str(props.afterLabel) || words.after];
  const sizes = '(min-width: 1200px) 1120px, 100vw';
  return (
    <figure className="s-figure" data-size="wide">
      <Compare
        before={<Picture image={before} sizes={sizes} />}
        after={<Picture image={after} sizes={sizes} />}
        labels={labels}
        hint={words.compare}
        start={Number(props.start ?? 50)}
        vertical={props.direction === 'up and down'}
        ratio={after.width / after.height}
      />
      {str(props.caption) && <figcaption>{str(props.caption)}</figcaption>}
    </figure>
  );
}

const ButtonBlock = ({ block, scene }) => (
  <div className="s-actions" data-align={str(block.props.align) || 'left'}>
    <SiteLinkButton
      link={block.props.button}
      base={scene.base}
      variant={
        block.props.style === 'outline' ? 'outline' : block.props.style === 'link' ? 'link' : undefined
      }
    />
  </div>
);

function Notice({ block, scene }) {
  const { props } = block;
  const tone = str(props.tone) || 'quiet';
  const Title = tone === 'band' ? 'h2' : 'strong';
  return (
    <aside
      className="s-notice"
      data-tone={tone}
      data-align={str(props.align) || undefined}
      data-narrow={props.narrow === true || undefined}
      style={str(props.color) ? { '--item': str(props.color) } : undefined}
    >
      {str(props.title) && <Title>{str(props.title)}</Title>}
      <RichText source={props.text} base={scene.base} />
      <SiteLinkButton
        link={props.button}
        base={scene.base}
        variant={tone === 'band' || tone === 'strong' ? undefined : 'link'}
      />
    </aside>
  );
}

const Faq = ({ block, scene }) => (
  <>
    <SectionTitle block={block} base={scene.base} />
    <div className="s-faq">
      {(block.props.items ?? []).map((item, i) => (
        <details key={i}>
          <summary>{item.question}</summary>
          <RichText source={item.answer} base={scene.base} />
        </details>
      ))}
    </div>
  </>
);

function Cards({ block, scene }) {
  const { props } = block;
  const look = str(props.look) || 'lines';
  return (
    <>
      <SectionTitle block={block} base={scene.base} />
      <ul
        className="s-points"
        data-look={look}
        data-align={str(props.align) || undefined}
        data-numbered={props.numbered === true || undefined}
        style={{ '--columns': Number(props.columns ?? 3) }}
      >
        {(props.items ?? []).map((item, i) => (
          <li key={i}>
            {str(item.photo) && (
              <Picture image={pic(scene, item.photo)} sizes="(min-width: 700px) 33vw, 100vw" />
            )}
            {str(item.icon) && (
              <p className="s-point-icon" aria-hidden>
                {str(item.icon)}
              </p>
            )}
            {str(item.badge) && <p className="s-badge">{str(item.badge)}</p>}
            <h3>{str(item.title)}</h3>
            <RichText source={item.text} base={scene.base} />
            <SiteLinkButton link={item.button} base={scene.base} variant="outline" />
          </li>
        ))}
      </ul>
    </>
  );
}

const Quote = ({ block, scene }) => (
  <figure className="s-quote">
    <blockquote>
      <RichText source={block.props.text} base={scene.base} />
    </blockquote>
    {str(block.props.by) && <figcaption>{str(block.props.by)}</figcaption>}
  </figure>
);

const FORM_WORDS = [
  'required',
  'choose',
  'sending',
  'sent',
  'again',
  'offline',
  'failed',
  'another',
  'preview',
];

function FormBlock({ block, scene, words }) {
  const { props } = block;
  const form = scene.site.forms.find((f) => f.id === props.form);
  if (!form) return scene.editing ? <Missing>Choose a form</Missing> : null;
  return (
    <div className="s-form-section" data-look={str(props.look) || undefined}>
      <SectionTitle block={block} base={scene.base} />
      <InquiryForm
        form={form}
        sends={scene.sends === true}
        path={scene.view.path}
        beside={props.beside === true}
        marks={props.marks === 'a star' ? 'star' : props.marks === 'nothing' ? 'none' : 'word'}
        wide={props.wide === true}
        foot={str(props.foot)}
        words={Object.fromEntries(FORM_WORDS.map((name) => [name, words[name]]))}
      />
    </div>
  );
}

function BookingBlock({ block, scene, words }) {
  const { props } = block;
  const form = scene.site.forms.find((f) => f.id === props.form);
  return (
    <Booking
      tutorId={scene.live?.tutorId ?? null}
      sends={scene.sends === true}
      words={{ ...words.booking, wrong: words.failed, preview: words.preview }}
      closed={
        <>
          {str(props.text) && (
            <div className="s-prose" data-width="narrow" data-align="center">
              <RichText source={props.text} base={scene.base} />
            </div>
          )}
          {form && (
            <FormBlock
              block={{
                id: block.id,
                type: 'form',
                props: {
                  form: form.id,
                  look: 'box',
                  marks: 'nothing',
                  beside: true,
                  wide: true,
                  title: props.title,
                  text: props.about,
                  foot: props.foot,
                },
              }}
              scene={scene}
              words={words}
            />
          )}
        </>
      }
    />
  );
}

/** Looks with a fixed place on an item. The others follow in the order of the fields. */
const PLACED = new Set(['before', 'badge', 'beside', 'pill', 'title', 'tag', 'foot']);
const lookOf = (field) => field.look ?? 'plain';
const paint = (field, entry) => field.color ?? field.colors?.[entry.choices[field.id]?.[0] ?? ''];
const dotted = (parts) =>
  parts.flatMap((part, i) => [
    i > 0 && (
      <span key={`d${i}`} aria-hidden>
        {' · '}
      </span>
    ),
    <span key={i}>{part}</span>,
  ]);

function Value({ field, text, base }) {
  if (field.kind !== 'link' || !/^(https?:|mailto:|tel:)/i.test(text))
    return <InlineText text={text} base={base} />;
  return (
    <a href={text} {...outside(text)}>
      {/^https?:/i.test(text) ? field.label : text.replace(/^(mailto:|tel:)/i, '')}
    </a>
  );
}

/** One cell of a styled table. A few words stay on one line, so narrow columns do not break them up. */
function Cell({ field, text, base }) {
  if (!text) return null;
  const Tag = lookOf(field) === 'strong' ? 'strong' : 'span';
  return (
    <Tag data-short={text.length <= 24 ? '' : undefined}>
      <Value field={field} text={text} base={base} />
    </Tag>
  );
}

/** One row with each of its fields in the look chosen for it. */
function ItemBody({ entry, fields, href, as: Tag, scene, more }) {
  const { base } = scene;
  const shown = fields.filter((f) => entry.values[f.id]);
  const at = (look) => shown.filter((f) => lookOf(f) === look);
  const value = (f) => <Value field={f} text={entry.values[f.id]} base={base} />;
  const filled = (f) => {
    const color = paint(f, entry);
    return color ? { background: color, color: readableOn(color, scene.site.theme.ink) } : undefined;
  };
  const inked = (f) => (paint(f, entry) ? { color: paint(f, entry) } : undefined);
  // Neighbours of the same kind stand together: plain ones as names and values, small capitals in one row.
  const runs = [];
  for (const f of shown.filter((f) => !PLACED.has(lookOf(f)))) {
    const last = runs.at(-1);
    if (last && lookOf(last[0]) === lookOf(f) && (lookOf(f) === 'plain' || lookOf(f) === 'meta'))
      last.push(f);
    else runs.push([f]);
  }
  return (
    <>
      {at('before').length > 0 && <p className="s-item-before">{dotted(at('before').map(value))}</p>}
      {at('badge').map((f) => (
        <p key={f.id} className="s-badge" style={filled(f)}>
          {value(f)}
        </p>
      ))}
      <Tag className="s-item-title">
        {href ? <a href={href}>{entry.title}</a> : entry.title}
        {at('beside').map((f) => (
          <span key={f.id} className="s-item-beside" style={inked(f)}>
            {value(f)}
          </span>
        ))}
        {at('pill').map((f) => (
          <span key={f.id} className="s-pill" style={filled(f)}>
            {value(f)}
          </span>
        ))}
      </Tag>
      {at('title').map((f) => (
        <p key={f.id} className="s-item-second">
          {value(f)}
        </p>
      ))}
      {at('tag').map((f) => (
        <p key={f.id} className="s-item-tag" style={inked(f)}>
          {value(f)}
        </p>
      ))}
      {entry.summary && (
        <p className="s-card-summary">
          <InlineText text={entry.summary} base={base} />
        </p>
      )}
      {runs.map((run) => {
        const [f] = run;
        const look = lookOf(f);
        if (look === 'plain') {
          return (
            <dl key={f.id} className="s-card-facts">
              {run.map((each) => (
                <div key={each.id}>
                  <dt>{each.label}</dt>
                  <dd>{entry.values[each.id]}</dd>
                </div>
              ))}
            </dl>
          );
        }
        if (look === 'meta') {
          return (
            <p key={f.id} className="s-item-meta">
              {dotted(run.map(value))}
            </p>
          );
        }
        if (look === 'checks' || look === 'bullets') {
          return (
            <ul key={f.id} className={look === 'checks' ? 's-checks' : 's-bullets'}>
              {entry.values[f.id]
                .split('\n')
                .filter((line) => line.trim())
                .map((line, i) => (
                  <li key={i}>
                    <InlineText text={line.replace(/^\s*[-*]\s+/, '')} base={base} />
                  </li>
                ))}
            </ul>
          );
        }
        return (
          <p key={f.id} className={`s-item-${look}`} style={inked(f)}>
            {value(f)}
          </p>
        );
      })}
      {at('foot').map((f) => (
        <p key={f.id} className="s-item-foot" style={inked(f)}>
          {value(f)}
        </p>
      ))}
      {more && href && (
        <p className="s-item-more" aria-hidden>
          {more} →
        </p>
      )}
    </>
  );
}

/** Layouts that always draw each row from its fields' looks. */
const DRAWN = new Set(['cards', 'people', 'posts', 'mentions', 'lines']);

function ListBlock({ block, scene, words }) {
  const { props } = block;
  const { base } = scene;
  const list = scene.site.lists.find((l) => l.id === props.list);
  if (!list) return scene.editing ? <Missing>Choose a list</Missing> : null;
  const layout = str(props.layout) || 'cards';
  const look = str(props.look) || 'plain';
  const fields = (props.fields ?? list.fields.map((f) => f.id)).flatMap(
    (id) => list.fields.find((f) => f.id === id) ?? [],
  );
  const colorBy = list.fields.find((f) => f.id === props.colors);
  // The entry someone is already looking at is not worth offering again.
  const entries = list.entries.filter((e) => e.key !== scene.view.entry?.key);
  const dayField = str(props.days) || Object.keys(entries.find((e) => e.days)?.days ?? {})[0] || '';
  const styled = look !== 'plain' || fields.some((f) => lookOf(f) !== 'plain');
  const sizes = { rows: '220px', people: '200px', legend: '40px', posts: '(min-width: 700px) 480px, 100vw' };
  const items = entries.map((entry) => {
    const href = list.detail ? siteHref(base, encodePath(entryPath(list, entry.slug))) : null;
    const color = colorBy?.colors?.[entry.choices[colorBy.id]?.[0] ?? ''];
    const shown = fields.filter((f) => entry.values[f.id]);
    return {
      key: entry.key,
      href,
      title: entry.title,
      summary: layout === 'agenda' ? '' : entry.summary,
      picture:
        entry.cover && ['cards', 'rows', 'people', 'posts', 'legend'].includes(layout) ? (
          <Picture
            image={scene.site.images[entry.cover]}
            sizes={sizes[layout] ?? '(min-width: 1000px) 33vw, (min-width: 640px) 50vw, 100vw'}
            decorative={list.detail || layout === 'legend'}
          />
        ) : null,
      facts: shown.map((f) => ({ label: f.label, value: entry.values[f.id] })),
      choices: entry.choices,
      body: DRAWN.has(layout) ? (
        <ItemBody
          entry={entry}
          fields={fields}
          href={href}
          as={layout === 'lines' ? 'span' : 'h3'}
          scene={scene}
          more={layout === 'posts' ? words.more : undefined}
        />
      ) : undefined,
      cells:
        layout === 'table' && styled
          ? fields.map((f) => <Cell key={f.id} field={f} text={entry.values[f.id]} base={base} />)
          : undefined,
      color,
      // Days and names of months are bold, so they stay white on most colors.
      on: color && readableOn(color, scene.site.theme.ink, layout === 'calendar' ? 1.8 : undefined),
      days: entry.days?.[dayField],
    };
  });
  const filterOf = (id) => {
    const field = list.fields.find((f) => f.id === id);
    return field?.options
      ? [
          {
            id,
            label: field.label,
            options: field.options.filter((o) => entries.some((e) => e.choices[id]?.includes(o))),
            colors: field.colors,
          },
        ]
      : [];
  };
  const group = ['agenda', 'lines'].includes(layout) ? (filterOf(str(props.group))[0] ?? null) : null;
  // These carry their title inside their own box or row.
  const mentions = layout === 'mentions' || layout === 'legend' || (layout === 'lines' && look !== 'plain');
  return (
    <>
      {!mentions && <SectionTitle block={block} base={base} />}
      <Listing
        items={items}
        filters={(props.filters ?? []).flatMap(filterOf)}
        filterStyle={props.filterStyle === 'menu' ? 'menu' : 'buttons'}
        layout={layout}
        look={look}
        columns={Number(props.columns ?? 0)}
        lead={props.lead === true}
        align={str(props.align)}
        group={group}
        limit={Number(props.limit ?? 0)}
        heading={str(props.heading)}
        headings={fields.map((f) => f.label)}
        legend={
          props.legend === true && colorBy
            ? (filterOf(colorBy.id)[0]?.options ?? []).flatMap((name) =>
                colorBy.colors?.[name] ? [{ label: name, color: colorBy.colors[name] }] : [],
              )
            : []
        }
        calendar={
          layout === 'calendar'
            ? { from: str(props.from), months: Number(props.months ?? 12), locale: words.locale }
            : null
        }
        caps={mentions ? str(props.title) : ''}
        label={str(props.title) || list.name}
        foot={str(props.foot)}
        words={{ all: words.all, nothing: words.nothing, empty: words.empty }}
      />
      {props.more ? (
        <div className="s-actions">
          <SiteLinkButton link={props.more} base={base} variant="outline" />
        </div>
      ) : null}
    </>
  );
}

function TimetableBlock({ block, scene, words }) {
  const { props } = block;
  const list = scene.site.lists.find((l) => l.id === props.list);
  return (
    <Timetable
      title={str(props.title)}
      schedule={scene.live?.schedule ?? null}
      words={{ ...words.timetable, locale: words.locale }}
      contact={siteHref(scene.base, '/contact')}
      levels={
        list && (
          <ListBlock
            block={{
              id: block.id,
              type: 'list',
              props: { list: list.id, layout: 'legend', title: props.listTitle },
            }}
            scene={scene}
            words={words}
          />
        )
      }
    />
  );
}

const ReviewsBlock = ({ block, scene }) =>
  scene.live?.reviews ? (
    <Reviews title={str(block.props.title)} data={scene.live.reviews} />
  ) : scene.editing ? (
    <Missing>Google reviews show here once Google is connected</Missing>
  ) : null;

/** Shown by Instagram itself, in a frame of its own. Nothing of it runs in this page. */
function Instagram({ block, words }) {
  const profile = str(block.props.profile).replace(/^@/, '');
  if (!/^[\w.]{1,40}$/.test(profile)) return null;
  return (
    <div className="s-instagram">
      {str(block.props.title) && <h2 className="s-prose-title">{str(block.props.title)}</h2>}
      <div className="s-instagram-frame">
        <iframe
          src={`https://www.instagram.com/${profile}/embed/`}
          title={`${words.follow}: @${profile}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        />
        <p>
          <a href={`https://www.instagram.com/${profile}/`} {...outside('https://')}>
            {words.follow} @{profile}
          </a>
        </p>
      </div>
    </div>
  );
}

function Facts({ block }) {
  const values = block.props.values ?? [];
  if (!values.length) return null;
  return (
    <>
      {str(block.props.title) && (
        <header className="s-section-head">
          <h2>{str(block.props.title)}</h2>
        </header>
      )}
      <dl className="s-facts">
        {values.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>
              {f.kind === 'link' && /^(https?|mailto|tel):/i.test(f.value) ? (
                <a href={f.value} {...outside(f.value)}>
                  {f.value.replace(/^(https?:\/\/|mailto:|tel:)/, '')}
                </a>
              ) : (
                f.value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const PARTS = {
  hero: Hero,
  text: TextBlock,
  image: ImageBlock,
  gallery: Gallery,
  compare: CompareBlock,
  button: ButtonBlock,
  notice: Notice,
  faq: Faq,
  cards: Cards,
  quote: Quote,
  form: FormBlock,
  list: ListBlock,
  timetable: TimetableBlock,
  reviews: ReviewsBlock,
  booking: BookingBlock,
  facts: Facts,
  instagram: Instagram,
  divider: () => <hr />,
};

export function Blocks({ scene }) {
  const words = stringsFor(scene.view.language);
  const { blocks, title, width } = scene.view;
  // A section may sit in one box with the one above it.
  const groups = [];
  for (const block of blocks) {
    if (block.props.joined === true && groups.length) groups.at(-1).push(block);
    else groups.push([block]);
  }
  // The first opening, or else the first text with a title, carries the main heading of the page.
  const main = blocks.find((b) => b.type === 'hero' || (b.type === 'text' && b.props.title));
  /** "normal" is what a section does when nothing was chosen. */
  const space = (block) =>
    block.props.space === 'close' || block.props.space === 'closer' ? block.props.space : undefined;
  const part = (block, className) => {
    const Part = PARTS[block.type];
    if (!Part) return null;
    return (
      <section
        key={block.id}
        className={className}
        data-type={block.type}
        data-variant={str(block.props.layout) || str(block.props.look) || str(block.props.tone) || undefined}
        data-space={className === 's-section' ? space(block) : undefined}
        data-block={scene.editing ? block.id : undefined}
      >
        <Part block={block} scene={scene} words={words} first={block === main} />
      </section>
    );
  };
  return (
    <div className="s-page" style={width ? { '--s-container': `${width}px` } : undefined}>
      {/* Every page has one main heading, also when it does not open with a title section. */}
      {!main && (
        <div className="s-section" data-type="title">
          <h1>{title}</h1>
          <Versions scene={scene} />
        </div>
      )}
      {groups.map((group) => {
        const [lead] = group;
        const box =
          lead.type === 'text' && BOXES.has(str(lead.props.look)) ? str(lead.props.look) : undefined;
        if (group.length === 1 && !box) return part(lead, 's-section');
        return (
          <div key={lead.id} className="s-section s-group" data-box={box} data-space={space(lead)}>
            {group.map((block) => part(block, 's-part'))}
          </div>
        );
      })}
    </div>
  );
}
