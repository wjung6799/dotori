'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { ChevronRight, Close, FileUp, Picture, Plus, Trash } from '@/components/workspace/icons';
import { shrink } from '@/components/workspace/shrink';
import { attempt, cx, Dialog, toast } from '@/components/workspace/ui';
import { SITE_BLOCKS } from '@/lib/website/blocks';
import { linkedFile, linkedPage, pageLink } from '@/lib/website/model';
import { columnOf } from '@/lib/website/tables';
import { useSite } from './useSite';

// What the panels are made of. Everything saves itself: words a moment after typing stops, all else
// at once. An edit that depends on what is saved is a function of it (see `change` in ./useSite.jsx).

export const Field = ({ label, help, children, id }) => (
  <div className="st-field">
    <label htmlFor={id}>{label}</label>
    {children}
    {help && <p className="st-help">{help}</p>}
  </div>
);
export const Row = ({ label, children }) => (
  <div className="st-row">
    <span>{label}</span>
    {children}
  </div>
);
export const Heading = ({ children, action }) => (
  <div className="st-heading">
    <h3>{children}</h3>
    {action}
  </div>
);
export const Fold = ({ title, open, children }) => (
  <details className="st-fold" open={open || undefined}>
    <summary>{title}</summary>
    <div>{children}</div>
  </details>
);

const Up = (props) => <ChevronRight {...props} style={{ transform: 'rotate(-90deg)' }} />;
const Down = (props) => <ChevronRight {...props} style={{ transform: 'rotate(90deg)' }} />;

export const IconButton = ({ icon: Icon, label, ...props }) => (
  <button type="button" className="icon-btn small" aria-label={label} title={label} {...props}>
    <Icon size={15} />
  </button>
);
/** Up, down and away, for anything that stands in an order. */
export const Moves = ({ name, first, last, onMove, onRemove, away = Trash }) => (
  <span className="st-moves">
    <IconButton icon={Up} label={`Move ${name} up`} disabled={first} onClick={() => onMove(-1)} />
    <IconButton icon={Down} label={`Move ${name} down`} disabled={last} onClick={() => onMove(1)} />
    {onRemove && <IconButton icon={away} label={`Remove ${name}`} onClick={onRemove} />}
  </span>
);
export const AddButton = ({ children, ...props }) => (
  <button type="button" className="btn btn-ghost btn-sm" {...props}>
    <Plus size={14} /> {children}
  </button>
);

/** The list with the entry at a place moved by one, or the list itself where that leads nowhere. */
export function swapped(list, at, by) {
  if (at < 0 || at + by < 0 || at + by >= list.length) return list;
  const next = [...list];
  [next[at], next[at + by]] = [next[at + by], next[at]];
  return next;
}

/**
 * Words that save themselves a moment after typing stops. What was typed stays on the screen until the
 * saved value changes, so a failed save never wipes it.
 */
function useTyped(value, commit) {
  const [text, setText] = useState(null);
  const [seen, setSeen] = useState(value);
  const [focused, setFocused] = useState(false);
  if (seen !== value) {
    setSeen(value);
    if (!focused) setText(null);
  }
  const timer = useRef(undefined);
  const latest = useRef({ text: null, value, commit });
  useEffect(() => {
    latest.current = { text, value, commit };
  });
  const send = () => {
    clearTimeout(timer.current);
    const now = latest.current;
    if (now.text !== null && now.text !== now.value) now.commit(now.text);
  };
  // Closing the panel sends what was still waiting.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      const now = latest.current;
      if (now.text !== null && now.text !== now.value) now.commit(now.text);
    },
    [],
  );
  return {
    value: text ?? value,
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      send();
    },
    onChange: (e) => {
      setText(e.target.value);
      clearTimeout(timer.current);
      timer.current = setTimeout(send, 700);
    },
  };
}

export function TextInput({ label, value, onChange, placeholder, help, hideLabel }) {
  const id = useId();
  const typed = useTyped(value ?? '', onChange);
  const input = (
    <input
      id={id}
      className="st-input"
      aria-label={hideLabel ? label : undefined}
      placeholder={placeholder}
      {...typed}
      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
    />
  );
  return hideLabel ? (
    input
  ) : (
    <Field label={label} help={help} id={id}>
      {input}
    </Field>
  );
}

export function LongInput({ label, value, onChange, help, rows = 4, placeholder }) {
  const id = useId();
  const typed = useTyped(value ?? '', onChange);
  return (
    <Field label={label} help={help} id={id}>
      <textarea id={id} rows={rows} className="st-input" placeholder={placeholder} {...typed} />
    </Field>
  );
}

/** A whole number that may be left empty. Saved when the field is left. */
export function NumberInput({ label, value, onChange, min, max, placeholder, help, any }) {
  const id = useId();
  return (
    <Field label={label} help={help} id={id}>
      <input
        id={id}
        className="st-input"
        type="number"
        step={any ? 'any' : 1}
        min={min}
        max={max}
        placeholder={placeholder}
        defaultValue={value ?? ''}
        key={value ?? 'none'}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const typed = e.target.value.trim() === '' ? null : Number(e.target.value);
          let next = typed === null || !Number.isFinite(typed) ? null : typed;
          if (next !== null && !any) next = Math.min(max, Math.max(min, Math.round(next)));
          if (next !== (value ?? null)) onChange(next);
          else e.target.value = value ?? '';
        }}
      />
    </Field>
  );
}

/** What somebody picks shows at once. When the answer is here, what was really saved shows again. */
function useAtOnce(value, onChange) {
  const { saving } = useSite();
  const [picked, setPicked] = useState(undefined);
  useEffect(() => {
    if (saving !== 'saving') setPicked(undefined);
  }, [saving, value]);
  const pick = (next) => {
    setPicked(next);
    onChange(next);
  };
  return [picked === undefined ? value : picked, pick];
}

export function Select({ label, value, onChange, options, className }) {
  const [shown, pick] = useAtOnce(value, onChange);
  return (
    <select
      aria-label={label}
      className={cx('st-input', className)}
      value={shown}
      onChange={(e) => pick(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Check({ label, checked, onChange, className }) {
  const [shown, pick] = useAtOnce(checked, onChange);
  return (
    <label className={className}>
      <input type="checkbox" checked={shown} onChange={(e) => pick(e.target.checked)} />
      {label}
    </label>
  );
}

function SmallNumber({ label, value, min, max, onChange }) {
  const [shown, pick] = useAtOnce(value, onChange);
  return (
    <input
      type="number"
      aria-label={label}
      className="st-input short"
      min={min}
      max={max}
      value={shown}
      onChange={(e) => e.target.value !== '' && pick(Number(e.target.value))}
    />
  );
}

/** `slow`: for what is more than a change to the draft. It only moves once it is done. */
export function Switch({ label, checked, onChange, disabled, slow }) {
  const [picked, pick] = useAtOnce(checked, onChange);
  const shown = slow ? checked : picked;
  return (
    <button
      type="button"
      role="switch"
      className="st-switch"
      aria-checked={shown}
      aria-label={label}
      disabled={disabled}
      onClick={() => (slow ? onChange : pick)(!shown)}
    >
      <span />
    </button>
  );
}
export const SwitchRow = ({ label, ...props }) => (
  <Row label={label}>
    <Switch label={label} {...props} />
  </Row>
);

export const Picker = ({ label, value, onChange, options, none, help }) => (
  <Field label={label} help={help}>
    <Select
      label={label}
      value={value ?? ''}
      onChange={(v) => onChange(v || null)}
      options={[{ value: '', label: none }, ...options.map((o) => ({ value: o.id, label: o.name }))]}
    />
  </Field>
);

/** A color that may be left out. Saved when the picker closes, not while it is dragged. */
export function ColorInput({ label, value, onChange, fixed }) {
  const shown = value ?? '#888888';
  // Without a color yet, the grey it shows is a choice like any other once somebody picked it.
  const picked = useRef(false);
  return (
    <Row label={label}>
      <span className="st-color">
        {!value && <small>Not set</small>}
        {value && !fixed && (
          <IconButton icon={Close} label={`${label}: no color`} onClick={() => onChange(null)} />
        )}
        <input
          type="color"
          aria-label={label}
          defaultValue={shown}
          key={shown}
          className={cx(!value && 'unset')}
          onInput={() => (picked.current = true)}
          onBlur={(e) => {
            if (picked.current && e.target.value !== value) onChange(e.target.value);
            picked.current = false;
          }}
        />
      </span>
    </Row>
  );
}

const asLink = (typed) => {
  const text = typed.trim();
  if (/^[a-z]+:/i.test(text)) return text;
  if (text.includes('@')) return `mailto:${text}`;
  return /^[+\d\s()-]+$/.test(text) ? `tel:${text.replace(/[^+\d]/g, '')}` : `https://${text}`;
};

/** A page of the website, a document, or a complete address somewhere else. */
export function LinkInput({ value, onChange, label = 'Goes to', none = 'Choose a page' }) {
  const { site } = useSite();
  const page = linkedPage(value ?? '');
  const file = linkedFile(value ?? '');
  // What someone is in the middle of choosing, before there is anything to save.
  const [choosing, setChoosing] = useState('');
  const kind = choosing || (file ? 'file' : value && !page ? '*' : '');
  return (
    <div className="st-stack">
      <Select
        label={label}
        value={kind || (page ?? '')}
        onChange={(v) => {
          const special = v === '*' || v === 'file';
          setChoosing(special ? v : '');
          if (!special) onChange(v ? pageLink(v) : '');
        }}
        options={[
          { value: '', label: none },
          ...site.draft.pages.map((p) => ({ value: p.id, label: `${p.title} (${p.path})` })),
          { value: 'file', label: 'A document (PDF)' },
          { value: '*', label: 'Another address' },
        ]}
      />
      {kind === '*' && (
        <TextInput
          label={`${label}: address`}
          hideLabel
          value={page || file ? '' : value}
          onChange={(v) => v.trim() && onChange(asLink(v))}
          placeholder="https://…, an email address or a phone number"
        />
      )}
      {kind === 'file' && (
        <FileButton
          pdf
          current={file && site.files[file]?.name}
          onPick={([picked]) => {
            setChoosing('');
            onChange(`file:${picked.id}`);
          }}
        />
      )}
    </div>
  );
}

/** Words and link of a button are saved together, each put on the button as it stands by then. */
export function ButtonInput({ label, value, onEdit }) {
  const [adding, setAdding] = useState(false);
  if (!value && !adding)
    return (
      <Row label={label}>
        <AddButton aria-label={`Add ${label.toLowerCase()}`} onClick={() => setAdding(true)}>
          Add
        </AddButton>
      </Row>
    );
  const now = value ?? { label: '', link: '' };
  return (
    <fieldset className="st-group">
      <legend>{label}</legend>
      <IconButton
        icon={Close}
        label={`Remove ${label.toLowerCase()}`}
        onClick={() => {
          setAdding(false);
          if (value) onEdit(() => null);
        }}
      />
      <TextInput
        label={`${label}: text`}
        hideLabel
        placeholder="Text on the button"
        value={now.label}
        onChange={(text) => onEdit((old) => ({ link: '', ...old, label: text }))}
      />
      {now.label && (
        <LinkInput
          label={`${label} goes to`}
          value={now.link}
          onChange={(link) => onEdit((old) => ({ label: now.label, ...old, link }))}
        />
      )}
    </fieldset>
  );
}

// ── Photos and documents ─────────────────────────────────────────────────────

export const thumbOf = (file) => file?.sizes?.[0]?.url ?? file?.url;

export async function uploadWebsiteFile(file) {
  const form = new FormData();
  form.append('file', await shrink(file));
  return api('website/files', { method: 'POST', form });
}

/** Everything uploaded so far, and the way to add more. */
export function FileDialog({ open, onClose, onPick, many, pdf, entry }) {
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    if (open) void attempt(async () => setFiles(await api('website/files')));
  }, [open]);
  const upload = async (chosen) => {
    if (!chosen.length) return;
    setBusy(true);
    const made = [];
    await attempt(async () => {
      for (const file of many ? chosen : chosen.slice(0, 1)) made.push(await uploadWebsiteFile(file));
    });
    setBusy(false);
    if (made.length) onPick(made);
  };
  const shown = (files ?? []).filter((f) => (f.mime === 'application/pdf') === Boolean(pdf));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={pdf ? 'Choose a document' : many ? 'Add photos' : 'Choose a photo'}
      size="lg"
    >
      {entry && (
        <div className="st-stack">
          <p className="st-help">Whichever row is open:</p>
          <div className="btn-row">
            {(many ? ['entry:gallery', ...ENTRY] : ENTRY).map((id) => (
              <button
                key={id}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onPick([{ id }])}
              >
                {ENTRY_WORDS[id]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => input.current.click()}
        >
          <FileUp size={15} /> {busy ? 'Uploading…' : 'Upload from this computer'}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple={many}
          accept={pdf ? 'application/pdf' : 'image/*'}
          onChange={(e) => {
            void upload([...e.target.files]);
            e.target.value = '';
          }}
        />
      </div>
      {files && !shown.length && <p className="st-help">Nothing here yet. Upload the first one.</p>}
      {pdf ? (
        <ul className="ws-picks">
          {shown.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onPick([f])}>
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="st-photos">
          {shown.map((f) => (
            <li key={f.id}>
              <button type="button" aria-label={`Use ${f.name}`} title={f.name} onClick={() => onPick([f])}>
                <img src={thumbOf(f)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
const ENTRY = ['entry:cover', 'entry:before', 'entry:after'];
const ENTRY_WORDS = {
  'entry:cover': 'Main photo of the row',
  'entry:before': 'Before photo of the row',
  'entry:after': 'After photo of the row',
  'entry:gallery': 'All other photos of the row',
};

function FileButton({ pdf, many, entry, current, children, onPick }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <Picture size={14} /> {current || children || (pdf ? 'Choose a document' : 'Choose a photo')}
      </button>
      <FileDialog
        open={open}
        pdf={pdf}
        many={many}
        entry={entry}
        onClose={() => setOpen(false)}
        onPick={(files) => {
          setOpen(false);
          onPick(files);
        }}
      />
    </>
  );
}

function Thumb({ id }) {
  const { site } = useSite();
  if (id.startsWith('entry:')) return <span className="st-thumb words">{ENTRY_WORDS[id]}</span>;
  return <img className="st-thumb" src={thumbOf(site.files[id])} alt="" />;
}

/** What a photo shows, for people who cannot see it. It belongs to the photo, wherever it is used. */
function AltInput({ id }) {
  const { site, change } = useSite();
  if (id.startsWith('entry:')) return null;
  return (
    <TextInput
      hideLabel
      label="What the photo shows"
      placeholder="What it shows, for people who cannot see it"
      value={site.draft.alts[id] ?? ''}
      onChange={(text) => void change([{ op: 'alt.set', fileId: id, text }])}
    />
  );
}

export function PhotoInput({ label, value, onChange, entry }) {
  return (
    <div className="st-field">
      <span className="st-label">{label}</span>
      {value && <Thumb id={value} />}
      <div className="btn-row">
        <FileButton entry={entry} onPick={([file]) => onChange(file.id)}>
          {value ? 'Change' : 'Choose a photo'}
        </FileButton>
        {value && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>
            Remove
          </button>
        )}
      </div>
      {value && <AltInput id={value} />}
    </div>
  );
}

export function PhotosInput({ label, value, onEdit, entry }) {
  return (
    <div className="st-field">
      <span className="st-label">{label}</span>
      <ul className="st-items">
        {value.map((id, i) => (
          <li key={id}>
            <div className="st-line">
              <Thumb id={id} />
              <Moves
                name={`photo ${i + 1}`}
                first={!i}
                last={i === value.length - 1}
                away={Close}
                onMove={(by) => onEdit((now) => swapped(now, now.indexOf(id), by))}
                onRemove={() => onEdit((now) => now.filter((x) => x !== id))}
              />
            </div>
            <AltInput id={id} />
          </li>
        ))}
      </ul>
      <FileButton
        many
        entry={entry}
        onPick={(files) => onEdit((now) => [...new Set([...now, ...files.map((f) => f.id)])])}
      >
        Add photos
      </FileButton>
    </div>
  );
}

// ── Everything a section can hold ────────────────────────────────────────────

/** Some fields mean something only while others have certain values. undefined stands for "not set". */
const applies = (field, props) =>
  Object.entries(field.when ?? {}).every(([name, values]) => values.includes(props[name] ?? undefined));

/** `onChange` gets the fields that change, or a function that makes them from the section as saved. */
export function SectionFields({ type, props, onChange, of }) {
  const { site } = useSite();
  const list = type === 'list' ? site.draft.lists.find((l) => l.id === props.list) : of;
  return Object.entries(SITE_BLOCKS[type]?.fields ?? {})
    .filter(([, field]) => applies(field, props))
    .map(([name, field]) => (
      <SectionField
        key={name}
        field={field}
        value={props[name]}
        list={list}
        entry={Boolean(of)}
        onChange={(value) => onChange({ [name]: value })}
        onEdit={(edit) => onChange((now) => ({ [name]: edit(now[name]) }))}
      />
    ));
}

const capital = (text) => text[0].toUpperCase() + text.slice(1);

function SectionField({ field, value, onChange, onEdit, list, entry }) {
  const { site } = useSite();
  const { label, help, rule } = field;
  switch (rule.kind) {
    case 'text':
      return rule.lines ? (
        <LongInput
          label={label}
          help={help ?? 'Up to four lines. Each one stands on its own.'}
          rows={2}
          value={value}
          onChange={(v) => onChange(v || null)}
        />
      ) : (
        <TextInput label={label} help={help} value={value} onChange={(v) => onChange(v || null)} />
      );
    case 'long':
      return (
        <LongInput label={label} help={help} rows={6} value={value} onChange={(v) => onChange(v || null)} />
      );
    case 'color':
      return <ColorInput label={label} value={value} onChange={onChange} />;
    case 'choice':
      return (
        <Row label={label}>
          <Select
            label={label}
            value={value ?? rule.options[0]}
            onChange={onChange}
            options={rule.options.map((o) => ({ value: o, label: capital(o) }))}
          />
        </Row>
      );
    case 'number':
      return (
        <Row label={label}>
          <SmallNumber
            label={label}
            min={rule.min}
            max={rule.max}
            value={Number(value ?? field.initial ?? rule.min)}
            onChange={onChange}
          />
        </Row>
      );
    case 'switch':
      return <SwitchRow label={label} checked={value === true} onChange={onChange} />;
    case 'photo':
      return <PhotoInput label={label} value={value} onChange={onChange} entry={entry} />;
    case 'photos':
      return (
        <PhotosInput
          label={label}
          value={value ?? []}
          onEdit={(edit) => onEdit((now) => edit(now ?? []))}
          entry={entry}
        />
      );
    case 'button':
      return <ButtonInput label={label} value={value} onEdit={onEdit} />;
    case 'form':
      return (
        <Picker
          label={label}
          value={value}
          onChange={onChange}
          options={site.draft.forms}
          none="Choose a form"
        />
      );
    case 'list':
      return (
        <Picker
          label={label}
          value={value}
          onChange={onChange}
          options={site.draft.lists}
          none="Choose a list"
        />
      );
    case 'field': {
      const table = site.draft.tables.find((t) => t.id === list?.table);
      const fits = (list?.fields ?? []).filter((f) => table && columnOf(table, f.column)?.type === rule.of);
      return fits.length ? (
        <Picker
          label={label}
          help={help}
          value={value}
          onChange={onChange}
          options={fits.map((f) => ({ id: f.id, name: f.label }))}
          none="Nothing"
        />
      ) : null;
    }
    case 'fields': {
      if (!list?.fields.length) return null;
      const all = list.fields.map((f) => f.id);
      const chosenIn = (now) => now ?? (label.startsWith('Visitors') ? [] : all);
      return (
        <fieldset className="st-checks">
          <legend>{label}</legend>
          {list.fields.map((f) => (
            <Check
              key={f.id}
              label={f.label}
              checked={chosenIn(value).includes(f.id)}
              onChange={(checked) =>
                onEdit((now) => all.filter((id) => (id === f.id ? checked : chosenIn(now).includes(id))))
              }
            />
          ))}
        </fieldset>
      );
    }
    case 'items':
      return (
        <ItemsInput
          label={label}
          rule={rule}
          start={field.initial?.[0]}
          value={value ?? []}
          onEdit={(edit) => onEdit((now) => edit(now ?? []))}
        />
      );
    default:
      return null;
  }
}

/**
 * A list inside a section, saved whole. Entries have no names of their own, so the one that was clicked
 * is found again by what it held on the screen: at its place if it is still there, wherever it moved to
 * otherwise, and at its place again if its own words were what just changed.
 */
function ItemsInput({ label, rule, value, onEdit, start }) {
  const place = (now, i) => {
    const shown = JSON.stringify(value[i]);
    if (JSON.stringify(now[i]) === shown) return i;
    const moved = now.findIndex((item) => JSON.stringify(item) === shown);
    return moved < 0 ? i : moved;
  };
  const set = (i, name, edit) =>
    onEdit((now) => {
      const at = place(now, i);
      return now.map((item, n) => (n === at ? { ...item, [name]: edit(item[name]) ?? undefined } : item));
    });
  // A new one starts with words where the first one of a new section has them, and nothing else.
  const fresh = () =>
    Object.fromEntries(
      Object.keys(start ?? rule.item)
        .filter((name) => ['text', 'long'].includes(rule.item[name]?.kind))
        .map((name) => [name, rule.item[name].label]),
    );
  return (
    <div className="st-field">
      <span className="st-label">{label}</span>
      <ul className="st-items">
        {value.map((item, i) => (
          <li key={i}>
            <div className="st-line">
              <small>{i + 1}</small>
              <Moves
                name={`${i + 1}`}
                first={!i}
                last={i === value.length - 1}
                onMove={(by) => onEdit((now) => swapped(now, place(now, i), by))}
                onRemove={() =>
                  onEdit((now) => {
                    const at = place(now, i);
                    return now.filter((_, n) => n !== at);
                  })
                }
              />
            </div>
            {Object.entries(rule.item).map(([name, r]) => {
              const props = { label: r.label, value: item[name], onChange: (v) => set(i, name, () => v) };
              if (r.kind === 'photo') return <PhotoInput key={name} {...props} />;
              if (r.kind === 'long') return <LongInput key={name} rows={2} {...props} />;
              if (r.kind === 'button')
                return (
                  <ButtonInput
                    key={name}
                    label={r.label}
                    value={item[name]}
                    onEdit={(edit) => set(i, name, edit)}
                  />
                );
              return <TextInput key={name} {...props} />;
            })}
          </li>
        ))}
      </ul>
      {value.length < rule.max && (
        <AddButton onClick={() => onEdit((now) => (now.length < rule.max ? [...now, fresh()] : now))}>
          Add one
        </AddButton>
      )}
    </div>
  );
}

/** Saves, then says so. For the few things that are more than a change to the draft. */
export async function act(work, said) {
  const done = await attempt(async () => {
    await work();
    return true;
  });
  if (done && said) toast(said);
  return done;
}
