'use client';

import { useState } from 'react';
import { Trash } from '@/components/workspace/icons';
import { useSure } from '@/components/workspace/ui';
import { api } from '@/components/workspace/api';
import { SITE_BLOCKS } from '@/lib/website/blocks';
import { SITE_LANGUAGES } from '@/lib/website/model';
import { LANGUAGE_NAMES } from '@/lib/website/strings';
import {
  act,
  Fold,
  LongInput,
  NumberInput,
  PhotoInput,
  Picker,
  Row,
  SectionFields,
  Select,
  SwitchRow,
  TextInput,
} from '../fields';
import { tidyPath, useOpenPage, useSite } from '../useSite';

/** A section of a page, or of the page made for each row of a list, and that list. */
function sectionOf(draft, id) {
  const of = draft.lists.find((l) => l.template.some((b) => b.id === id));
  return { of, block: (of?.template ?? draft.pages.flatMap((p) => p.blocks)).find((b) => b.id === id) };
}

/** People read {{City}}; the draft keeps {{field id}}, so a renamed field goes on working. */
const named = (props, fields = []) =>
  Object.fromEntries(
    Object.entries(props).map(([name, value]) => [
      name,
      typeof value === 'string'
        ? value.replace(/\{\{([\w-]+)\}\}/g, (all, id) => {
            const field = fields.find((f) => f.id === id);
            return field ? `{{${field.label}}}` : all;
          })
        : value,
    ]),
  );

export function BlockPanel({ id }) {
  const { change, show, site } = useSite();
  const open = useOpenPage();
  const { of, block } = sectionOf(site.draft, id);
  if (!block) return <p className="st-help">Click a part of the page to change it.</p>;
  const spec = SITE_BLOCKS[block.type];
  const update = (patch) =>
    void change(
      typeof patch !== 'function'
        ? [{ op: 'block.update', blockId: id, props: patch }]
        : ({ draft }) => {
            const now = sectionOf(draft, id);
            return now.block
              ? [{ op: 'block.update', blockId: id, props: patch(named(now.block.props, now.of?.fields)) }]
              : [];
          },
    );
  const { list, form } = block.props;
  return (
    <div className="st-stack loose">
      <p className="st-help">
        {spec.about}
        {of &&
          ` This is shown for every row of ${of.name}. Write {{title}}, {{summary}}${of.fields
            .map((f) => `, {{${f.label}}}`)
            .join('')} where the row's own words belong.`}
      </p>
      <SectionFields type={block.type} props={named(block.props, of?.fields)} of={of} onChange={update} />
      {(list || form) && (
        <div className="btn-row">
          {list && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => show({ kind: 'list', id: list })}
            >
              Edit the list
            </button>
          )}
          {list && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => show({ kind: 'table', id: site.draft.lists.find((l) => l.id === list)?.table })}
            >
              Edit its rows
            </button>
          )}
          {form && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => show({ kind: 'form', id: form })}
            >
              Edit the form
            </button>
          )}
        </div>
      )}
      <Remove
        label="Remove this section"
        onSure={async () => {
          const saved = await change([{ op: 'block.remove', blockId: id }]);
          if (saved) show(open?.kind === 'list' ? { kind: 'list', id: open.id } : { kind: 'page' });
        }}
      />
    </div>
  );
}

/** Asks once more. What is removed here can still be brought back from the history. */
export function Remove({ label, note, onSure }) {
  const [sure, setSure] = useSure();
  return (
    <div className="st-foot">
      <button
        type="button"
        className={`btn danger btn-sm${sure ? ' sure' : ''}`}
        onClick={() => {
          if (!sure) return setSure(true);
          setSure(null);
          return void onSure();
        }}
      >
        <Trash size={14} /> {sure ? 'Press again to remove' : label}
      </button>
      {note && <p className="st-help">{note}</p>}
    </div>
  );
}

/** Off the website at once, without publishing whatever else is in the draft. */
export function TakeDown({ what, target }) {
  const { site, read, redraw } = useSite();
  const [sure, setSure] = useSure();
  if (!site.on) return null;
  return (
    <div>
      <button
        type="button"
        className={`btn danger btn-sm${sure ? ' sure' : ''}`}
        onClick={() => {
          if (!sure) return setSure(true);
          setSure(null);
          return void act(async () => {
            await api('website/takedown', { method: 'POST', body: target });
            await read();
            redraw();
          }, 'Visitors no longer see it.');
        }}
      >
        {sure ? 'Press again to take it down' : `Take ${what} down now`}
      </button>
      <p className="st-help">
        Visitors stop seeing it at once, and nothing else is published. It stays here, switched off.
      </p>
    </div>
  );
}

export function PagePanel() {
  const open = useOpenPage();
  const { show } = useSite();
  if (!open) return <p className="st-help">Choose a page on the left.</p>;
  if (open.kind === 'list')
    return (
      <div className="st-stack">
        <p className="st-help">This page is made for every row of {open.title}.</p>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => show({ kind: 'list', id: open.id })}
          >
            Edit the list
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => show({ kind: 'table', id: open.list.table })}
          >
            Edit its rows
          </button>
        </div>
      </div>
    );
  return <PageFields key={open.page.id} page={open.page} />;
}

function PageFields({ page }) {
  const { site, change, go } = useSite();
  const { draft } = site;
  const home = page.path === '/';
  const update = (patch) => change([{ op: 'page.update', pageId: page.id, ...patch }]);
  // Versions of one page all point at the first of them, so the others are found from either side.
  const first = page.versionOf ?? page.id;
  const versions = draft.pages.filter((p) => p.id !== page.id && (p.versionOf ?? p.id) === first);
  const pair = (other) => {
    const version = (pageId, versionOf) => ({ op: 'page.update', pageId, versionOf });
    // When the others point at this page, they first become a group of their own.
    const leave = page.versionOf ? [] : versions.map((p, i) => version(p.id, i ? versions[0].id : null));
    const steps = other
      ? [...leave, version(page.id, other)]
      : page.versionOf
        ? [version(page.id, null)]
        : leave;
    if (steps.length) void change(steps);
  };
  // Open when there is something in it, and from then on as the person leaves it.
  const [unfolded] = useState(() => Boolean(page.language || versions.length || page.width));
  return (
    <div className="st-stack loose">
      <TextInput
        label="Title"
        value={page.title}
        onChange={(title) => title.trim() && void update({ title })}
        help="Used in the browser tab and in lists of pages."
      />
      {!home && (
        <TextInput
          label="Address"
          value={page.path}
          help="After publishing, the old address leads to the new one."
          onChange={(path) => void update({ path }).then((saved) => saved && go(tidyPath(path)))}
        />
      )}
      {!home && (
        <SwitchRow
          label="Part of the website"
          checked={!page.hidden}
          onChange={(on) => void update({ hidden: !on })}
        />
      )}
      <Fold title="Language and width" open={unfolded}>
        <Row label="Language">
          <Select
            label="Language"
            value={page.language ?? draft.language}
            onChange={(language) => void update({ language: language === draft.language ? null : language })}
            options={SITE_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] }))}
          />
        </Row>
        <Picker
          label="The same page in another language"
          value={versions[0]?.id}
          onChange={pair}
          options={draft.pages
            .filter((p) => p.id !== page.id)
            .map((p) => ({ id: p.id, name: `${p.title} (${p.path})` }))}
          none="None"
          help="Visitors can switch between the two. They need different languages."
        />
        <NumberInput
          label="Widest the contents get, in pixels"
          value={page.width}
          min={320}
          max={1600}
          placeholder="As wide as the design"
          onChange={(width) => void update({ width })}
        />
      </Fold>
      <Fold title="Search and sharing">
        <TextInput
          label="Title in search results"
          value={page.seo.title}
          placeholder={page.title}
          onChange={(title) => void update({ seo: { title } })}
        />
        <LongInput
          label="Description"
          rows={3}
          value={page.seo.description}
          onChange={(description) => void update({ seo: { description } })}
          help="One or two sentences. Search results often show them."
        />
        <PhotoInput
          label="Picture when shared"
          value={page.seo.image}
          onChange={(image) => void update({ seo: { image } })}
        />
        <SwitchRow
          label="Hide from search engines"
          checked={page.seo.noindex === true}
          onChange={(noindex) => void update({ seo: { noindex } })}
        />
      </Fold>
      {!home && !page.hidden && <TakeDown what="this page" target={{ pageId: page.id }} />}
      {!home && (
        <Remove
          label="Remove from the draft"
          note="Visitors keep seeing it until you publish."
          onSure={async () => {
            if (await change([{ op: 'page.remove', pageId: page.id }])) go('/');
          }}
        />
      )}
    </div>
  );
}
