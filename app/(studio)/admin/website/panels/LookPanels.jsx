'use client';

// Design, header and footer, the popup, and settings of the whole website.
import { Close } from '@/components/workspace/icons';
import { api } from '@/components/workspace/api';
import { EXTRA_COLORS, ORGANIZATION_KINDS, SITE_LANGUAGES } from '@/lib/website/model';
import { LANGUAGE_NAMES } from '@/lib/website/strings';
import {
  act,
  AddButton,
  ColorInput,
  Field,
  Fold,
  Heading,
  LinkInput,
  LongInput,
  Moves,
  PhotoInput,
  Row,
  Select,
  swapped,
  SwitchRow,
  TextInput,
} from '../fields';
import { useSite } from '../useSite';

const COLORS = {
  accent: 'Buttons and links',
  background: 'Background',
  panel: 'Bands and footer',
  ink: 'Text',
};
// The first option of each is what a design without that choice gets.
const CHOICES = {
  font: { label: 'Text', options: { sans: 'Sans-serif', serif: 'Serif', humanist: 'Segoe UI, Tahoma' } },
  headings: { label: 'Headings', options: { sans: 'Sans-serif', serif: 'Serif' } },
  corners: {
    label: 'Corners',
    options: { square: 'Square', soft: 'Slightly round', round: 'Round', large: 'Large and round' },
  },
  header: {
    label: 'Header',
    options: { bar: 'Menu right', center: 'Centered', banner: 'Colored band', pills: 'Menu in the middle' },
  },
  width: { label: 'Width', options: { normal: 'Normal', roomy: 'Roomy', wide: 'Wide' } },
  spacing: { label: 'Room between sections', options: { airy: 'Airy', close: 'Close' } },
  titles: { label: 'Largest titles', options: { large: 'Large', modest: 'Modest' } },
  footer: { label: 'Footer', options: { columns: 'Two columns', center: 'In the middle' } },
};
const optionsOf = (all) => Object.entries(all).map(([value, label]) => ({ value, label }));

export function DesignPanel() {
  const { site, change } = useSite();
  const { theme, logo, icon } = site.draft;
  const set = (patch) => void change([{ op: 'site.update', theme: patch }]);
  return (
    <div className="st-stack loose">
      <section className="st-stack">
        <Heading>Colors</Heading>
        {Object.entries(COLORS).map(([name, label]) => (
          <ColorInput
            key={name}
            fixed
            label={label}
            value={theme[name]}
            onChange={(v) => set({ [name]: v })}
          />
        ))}
        <Fold title="More colors">
          <p className="st-help">Each one follows from the four above until you choose it.</p>
          {Object.entries(EXTRA_COLORS).map(([name, label]) => (
            <ColorInput
              key={name}
              label={label}
              value={theme.colors?.[name]}
              onChange={(value) => set({ colors: { [name]: value } })}
            />
          ))}
        </Fold>
      </section>
      <section className="st-stack">
        <Heading>Shape</Heading>
        {Object.entries(CHOICES).map(([name, { label, options }]) => (
          <Row key={name} label={label}>
            <Select
              label={label}
              value={theme[name] ?? Object.keys(options)[0]}
              onChange={(value) => set({ [name]: value })}
              options={optionsOf(options)}
            />
          </Row>
        ))}
      </section>
      <PhotoInput
        label="Logo"
        value={logo ?? undefined}
        onChange={(id) => void change([{ op: 'site.update', logo: id }])}
      />
      <PhotoInput
        label="Small icon in the browser tab"
        value={icon ?? undefined}
        onChange={(id) => void change([{ op: 'site.update', icon: id }])}
      />
    </div>
  );
}

export function MenuPanel() {
  const { site, change } = useSite();
  const { menu, footer } = site.draft;
  return (
    <div className="st-stack loose">
      <section className="st-stack">
        <Heading>Menu</Heading>
        <Links
          below
          items={menu}
          onEdit={(edit) => void change((now) => [{ op: 'menu.set', items: edit(now.draft.menu) }])}
        />
        <p className="st-help">
          “Log In”, or the way back to the dashboard for those signed in, is always at the end.
        </p>
      </section>
      <section className="st-stack">
        <Heading>Footer</Heading>
        <LongInput
          label="Text"
          value={footer.text}
          onChange={(text) => void change([{ op: 'footer.set', text }])}
        />
        <Links
          items={footer.links}
          onEdit={(edit) => void change((now) => [{ op: 'footer.set', links: edit(now.draft.footer.links) }])}
        />
      </section>
    </div>
  );
}

/**
 * Links in order. In the menu an entry may look like a button and may open more below it. The whole
 * list is saved each time, so every change names its entry and is made to the list as it stands then.
 */
function Links({ items, onEdit, below, inner }) {
  const { site } = useSite();
  const set = (id, patch) =>
    onEdit((now) =>
      now.map((item) =>
        item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item,
      ),
    );
  const add = () =>
    onEdit((now) => {
      const { pages } = site.draft;
      const page = pages.find((p) => !now.some((i) => i.link === `page:${p.id}`)) ?? pages[0];
      const id = `mi_${crypto.randomUUID().slice(0, 8)}`;
      return [...now, { id, label: page.title, link: `page:${page.id}` }];
    });
  return (
    <div className="st-stack">
      <ul className={inner ? 'st-items inner' : 'st-items'}>
        {items.map((item, i) => (
          <li key={item.id}>
            <div className="st-line">
              <TextInput
                hideLabel
                label={`Text of ${item.label}`}
                value={item.label}
                onChange={(label) => label.trim() && set(item.id, { label })}
              />
              <Moves
                name={item.label}
                first={!i}
                last={i === items.length - 1}
                away={Close}
                onMove={(by) =>
                  onEdit((now) =>
                    swapped(
                      now,
                      now.findIndex((x) => x.id === item.id),
                      by,
                    ),
                  )
                }
                onRemove={() => onEdit((now) => now.filter((x) => x.id !== item.id))}
              />
            </div>
            <LinkInput
              label={`${item.label} goes to`}
              value={item.link}
              onChange={(link) => set(item.id, { link })}
              none={item.items?.length ? 'Nowhere, it only opens its list' : undefined}
            />
            {below && (
              <>
                <SwitchRow
                  label="Looks like a button"
                  checked={item.strong === true}
                  onChange={(strong) => set(item.id, { strong })}
                />
                <Links
                  inner={item.label}
                  items={item.items ?? []}
                  onEdit={(edit) => set(item.id, (now) => ({ items: edit(now.items ?? []) }))}
                />
              </>
            )}
          </li>
        ))}
      </ul>
      <AddButton onClick={add}>{inner ? `Add a link below ${inner}` : 'Add a link'}</AddButton>
    </div>
  );
}

/** The message over the page. The whole of it is saved each time; null takes it away. */
export function PopupPanel() {
  const { site, change } = useSite();
  const now = site.draft.announcement;
  const save = (announcement) => void change([{ op: 'site.update', announcement }]);
  const set = (patch) =>
    void change(({ draft }) =>
      draft.announcement ? [{ op: 'site.update', announcement: { ...draft.announcement, ...patch } }] : [],
    );
  if (!now)
    return (
      <div className="st-stack">
        <p className="st-help">A message that opens over the page, such as the end of registration.</p>
        <AddButton onClick={() => save({ title: 'Announcement', text: '', button: 'Got it', on: 'home' })}>
          Add a popup
        </AddButton>
      </div>
    );
  return (
    <div className="st-stack loose">
      <p className="st-help">
        Opens once per visit until the visitor closes it. After you change its words, everyone sees it once
        more.
      </p>
      <TextInput label="Title" value={now.title} onChange={(title) => title.trim() && set({ title })} />
      <LongInput label="Text" rows={5} value={now.text} onChange={(text) => set({ text })} />
      <TextInput
        label="Button that closes it"
        value={now.button}
        onChange={(button) => button.trim() && set({ button })}
      />
      <Row label="Opens on">
        <Select
          label="Opens on"
          value={now.on}
          onChange={(on) => set({ on })}
          options={optionsOf({ home: 'The home page', 'every page': 'Every page' })}
        />
      </Row>
      <Field label="First day it no longer opens" help="Leave empty to keep it until you remove it.">
        <input
          type="date"
          className="st-input"
          aria-label="First day it no longer opens"
          defaultValue={now.until ?? ''}
          key={now.until ?? ''}
          onBlur={(e) => e.target.value !== (now.until ?? '') && set({ until: e.target.value || null })}
        />
      </Field>
      <div className="st-foot">
        <button type="button" className="btn danger btn-sm" onClick={() => save(null)}>
          Remove the popup
        </button>
      </div>
    </div>
  );
}

const KINDS = {
  Organization: 'An organization',
  LocalBusiness: 'A local business',
  EducationalOrganization: 'A school',
};
const DETAILS = {
  email: 'Email',
  phone: 'Phone',
  street: 'Street and number',
  city: 'City',
  region: 'State',
  postcode: 'ZIP code',
  country: 'Country',
};

export function SettingsPanel() {
  const { site, change, read } = useSite();
  const { name, description, language, organization, redirects } = site.draft;
  const save = (patch) => void change([{ op: 'site.update', ...patch }]);
  const say = (patch) =>
    void change(({ draft }) => [
      {
        op: 'site.update',
        organization: { kind: 'EducationalOrganization', ...draft.organization, ...patch },
      },
    ]);
  const pages = new Map(site.draft.pages.map((p) => [`page:${p.id}`, p.path]));
  return (
    <div className="st-stack loose">
      <TextInput label="Name visitors see" value={name} onChange={(v) => v.trim() && save({ name: v })} />
      <LongInput
        label="Description"
        rows={3}
        value={description}
        help="Search engines show it for the home page."
        onChange={(v) => save({ description: v })}
      />
      <p className="st-help">
        The website is written in {LANGUAGE_NAMES[language ?? SITE_LANGUAGES[0]]}. A page in another language
        says so under Page.
      </p>
      <Fold title="Details for search engines">
        <p className="st-help">Search engines and maps read these. Write only what anyone may know.</p>
        <Row label="This is">
          <Select
            label="This is"
            value={organization?.kind ?? 'EducationalOrganization'}
            onChange={(kind) => say({ kind })}
            options={ORGANIZATION_KINDS.map((kind) => ({ value: kind, label: KINDS[kind] }))}
          />
        </Row>
        {Object.entries(DETAILS).map(([key, label]) => (
          <TextInput
            key={key}
            label={label}
            value={organization?.[key]}
            onChange={(v) => say({ [key]: v })}
          />
        ))}
      </Fold>
      <Fold title={`Old addresses (${redirects.length})`}>
        <p className="st-help">
          These lead to where a page is now. New ones are added when an address changes.
        </p>
        <ul className="st-items">
          {redirects.map(({ from, to }) => (
            <li key={from}>
              <div className="st-line">
                <small className="grow">
                  {from} → {pages.get(to) ?? to}
                </small>
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label={`Remove ${from}`}
                  onClick={() => void change([{ op: 'redirect.set', from, to: null }])}
                >
                  <Close size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Fold>
      {site.live && (
        <section className="st-stack st-box">
          <SwitchRow
            slow
            label="Visitors get this website"
            checked={site.on}
            onChange={(on) =>
              void act(
                async () => {
                  await api('website/switch', { method: 'POST', body: { on } });
                  await read();
                },
                on ? 'Visitors get this website again.' : 'Visitors get the old pages again.',
              )
            }
          />
          <p className="st-help">
            Off, visitors get the pages that were built into the app before. Nothing here is lost. It takes up
            to 15 seconds to show.
          </p>
        </section>
      )}
    </div>
  );
}
