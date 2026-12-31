'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const TYPES = { email: 'email', phone: 'tel', number: 'number', date: 'date' };
const COMPLETE = { email: 'email', phone: 'tel' };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const never = () => () => {};

/**
 * A form of the website. Every filled-in form has one key for as long as it is on screen, so sending
 * again after a lost connection never saves it twice. In a preview `sends` is false and nothing goes out.
 */
export function InquiryForm({ form, sends, path, beside, marks = 'word', wide, foot, words }) {
  const [state, setState] = useState({ at: 'writing' });
  const [wrong, setWrong] = useState({});
  const key = useRef(null);
  const box = useRef(null);
  const thanks = useRef(null);
  const busy = state.at === 'sending';
  // Sent before the page's script runs, a form goes to the address of its page: nothing would be saved, and every
  // answer would stand in that address. The button waits for the script, and "post" keeps answers out of an address
  // whatever happens.
  const awake = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  useEffect(() => {
    if (state.at === 'sent') thanks.current?.focus();
  }, [state.at]);

  const send = async () => {
    const data = new FormData(box.current);
    const values = {};
    for (const field of form.fields)
      values[field.id] =
        field.type === 'choices'
          ? data.getAll(field.id)
          : field.type === 'consent'
            ? data.has(field.id)
            : (data.get(field.id) ?? '');
    if (!sends) return setState({ at: 'stopped', message: words.preview });
    setWrong({});
    setState({ at: 'sending' });
    key.current ??= crypto.randomUUID();
    for (let attempt = 0; attempt < 4; attempt++) {
      let answer;
      try {
        const response = await fetch('/api/website/forms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            form: form.id,
            key: key.current,
            path,
            values,
            trap: data.get('contact_extra') || undefined,
          }),
        });
        if (response.status >= 500) throw new Error();
        answer = await response.json();
      } catch {
        // The connection dropped, or the answer got lost on the way back. The key makes trying again safe.
        await wait(700 * 2 ** attempt);
        continue;
      }
      if (answer.ok) return setState({ at: 'sent' });
      if (answer.fields) {
        setWrong(answer.fields);
        const first = form.fields.find((f) => answer.fields[f.id]);
        if (first) box.current?.querySelector(`[name="${first.id}"]`)?.focus();
      }
      return setState({ at: 'stopped', message: answer.message ?? words.failed });
    }
    setState({ at: 'stopped', message: words.offline });
  };

  if (state.at === 'sent') {
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="s-form-sent">
        <p className="s-form-sent-title">{words.sent}</p>
        <p>{form.done}</p>
        <button
          type="button"
          className="s-link"
          onClick={() => {
            key.current = null;
            setState({ at: 'writing' });
          }}
        >
          {words.another}
        </button>
      </div>
    );
  }
  return (
    <form
      ref={box}
      method="post"
      noValidate
      className="s-form"
      data-beside={beside || undefined}
      data-wide={wide || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void send();
      }}
    >
      {form.fields.map((field) => (
        <Field key={field.id} field={field} problem={wrong[field.id]} marks={marks} words={words} />
      ))}
      <div aria-hidden className="s-form-extra">
        <label>
          contact_extra
          <input name="contact_extra" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {state.at === 'stopped' && (
        <p role="alert" className="s-form-problem">
          {state.message}
        </p>
      )}
      <button type="submit" className="s-button" disabled={!awake} aria-disabled={busy}>
        {busy
          ? words.sending
          : state.at === 'stopped' && !Object.keys(wrong).length
            ? words.again
            : form.button}
      </button>
      {foot && <p className="s-form-foot">{foot}</p>}
    </form>
  );
}

function Field({ field, problem, marks, words }) {
  const id = `f-${field.id}`;
  const described =
    [field.help && `${id}-help`, problem && `${id}-problem`].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    name: field.id,
    'aria-required': field.required || undefined,
    'aria-invalid': problem ? true : undefined,
    'aria-describedby': described,
  };
  const label = (
    <>
      {field.label}
      {/* Without the word, the field itself still says that it must be filled in. */}
      {field.required && marks === 'word' && <em>{words.required}</em>}
      {field.required && marks === 'star' && (
        <span className="s-star" aria-hidden>
          {' *'}
        </span>
      )}
    </>
  );
  const notes = (
    <>
      {field.help && (
        <small id={`${id}-help`} className="s-field-help">
          {field.help}
        </small>
      )}
      {problem && (
        <small id={`${id}-problem`} className="s-field-problem">
          {problem}
        </small>
      )}
    </>
  );
  if (field.type === 'consent') {
    return (
      <div className="s-field" data-long="">
        <label className="s-check">
          <input type="checkbox" {...common} />
          <span>{label}</span>
        </label>
        {notes}
      </div>
    );
  }
  if (field.type === 'choices' || (field.type === 'choice' && field.options.length <= 5 && !field.menu)) {
    return (
      <fieldset className="s-field" data-long="" aria-describedby={described}>
        <legend>{label}</legend>
        <div className="s-options">
          {field.options.map((o) => (
            <label key={o.id} className="s-check">
              <input type={field.type === 'choice' ? 'radio' : 'checkbox'} name={field.id} value={o.id} />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
        {notes}
      </fieldset>
    );
  }
  return (
    <div className="s-field" data-long={field.type === 'long' || field.type === 'choice' ? '' : undefined}>
      <label htmlFor={id}>{label}</label>
      {field.type === 'long' ? (
        <textarea rows={field.lines ?? 5} maxLength={5_000} placeholder={field.example} {...common} />
      ) : field.type === 'choice' ? (
        <select defaultValue="" {...common}>
          <option value="">{field.example || words.choose}</option>
          {field.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={TYPES[field.type] ?? 'text'}
          autoComplete={COMPLETE[field.type]}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          maxLength={300}
          placeholder={field.example}
          {...common}
        />
      )}
      {notes}
    </div>
  );
}
