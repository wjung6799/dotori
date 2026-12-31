'use client';

import { useEffect, useRef, useState } from 'react';

const EMPTY = { studentName: '', grade: '', track: '', parentName: '', email: '', phone: '', website: '' };

/**
 * Open times for the free diagnostic, and booking one of them. Times and bookings go through the same
 * addresses as before (/api/booking/…). While nothing is open, `closed` stands here instead, so the
 * page never ends in an empty list.
 */
export function Booking({ tutorId, sends, closed, words }) {
  const [slots, setSlots] = useState(tutorId ? null : []);
  const [picked, setPicked] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState({ at: 'writing' });
  const thanks = useRef(null);
  useEffect(() => {
    if (!tutorId) return;
    fetch(`/api/booking/slots?kind=diagnostic&tutorId=${tutorId}&days=42`)
      .then((r) => r.json())
      .then((d) => setSlots(d.slots ?? []))
      .catch(() => setSlots([]));
  }, [tutorId]);
  useEffect(() => {
    if (state.at === 'done') thanks.current?.focus();
  }, [state.at]);

  const input = (name) => ({
    id: `b-${name}`,
    name,
    value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });
  const book = async () => {
    if (!picked) return;
    if (!sends) return setState({ at: 'stopped', message: words.preview });
    setState({ at: 'sending' });
    try {
      const response = await fetch('/api/booking/diagnostic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          track: form.track || undefined,
          scheduleId: picked.scheduleId,
          dateKey: picked.dateKey,
          // Literacy students are placed into a level from this visit, so their email says so.
          purpose: form.track === 'language' ? 'placement' : 'diagnostic',
        }),
      });
      const answer = await response.json().catch(() => ({}));
      setState(response.ok ? { at: 'done' } : { at: 'stopped', message: answer.error ?? words.wrong });
    } catch {
      setState({ at: 'stopped', message: words.wrong });
    }
  };

  if (state.at === 'done')
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="s-booking-box s-booking-done">
        <h2>{words.done}</h2>
        <p>
          <strong>{picked.dateLabel}</strong> · {picked.timeLabel}
        </p>
        <p>{words.doneText.replace('{email}', form.email)}</p>
      </div>
    );
  if (slots?.length === 0) return closed;

  const days = [...new Set((slots ?? []).map((s) => s.dateKey))].map((key) =>
    slots.filter((s) => s.dateKey === key),
  );
  return (
    <div className="s-booking">
      <div className="s-booking-box">
        <h2>1. {words.pick}</h2>
        <p className="s-booking-note">{words.pickText}</p>
        {slots === null && <p className="s-booking-note">{words.loading}</p>}
        {days.map((day) => (
          <fieldset key={day[0].dateKey}>
            <legend>{day[0].dateLabel}</legend>
            {day.map((slot) => (
              <button
                key={slot.scheduleId}
                type="button"
                aria-pressed={picked === slot}
                onClick={() => setPicked(slot)}
              >
                {slot.timeLabel}
              </button>
            ))}
          </fieldset>
        ))}
      </div>
      <form
        className="s-booking-box s-form"
        data-waiting={picked ? undefined : ''}
        onSubmit={(e) => {
          e.preventDefault();
          if (state.at !== 'sending') void book();
        }}
      >
        <h2>2. {words.details}</h2>
        <p className="s-booking-note">
          {picked ? (
            <>
              <strong>{picked.dateLabel}</strong> · {picked.timeLabel}
            </>
          ) : (
            words.first
          )}
        </p>
        <Field name="studentName" label={words.student}>
          <input required maxLength={120} {...input('studentName')} />
        </Field>
        <Field name="grade" label={words.grade}>
          <input required maxLength={40} {...input('grade')} />
        </Field>
        <Field name="track" label={words.track}>
          <select required {...input('track')}>
            <option value="">{words.choose}</option>
            <option value="language">{words.literacy}</option>
            <option value="math">{words.math}</option>
            <option value="both">{words.both}</option>
          </select>
        </Field>
        <Field name="parentName" label={words.parent}>
          <input required maxLength={120} autoComplete="name" {...input('parentName')} />
        </Field>
        <Field name="email" label={words.email}>
          <input required type="email" maxLength={200} autoComplete="email" {...input('email')} />
        </Field>
        <Field name="phone" label={words.phone}>
          <input type="tel" maxLength={40} autoComplete="tel" {...input('phone')} />
        </Field>
        <div aria-hidden className="s-form-extra">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" {...input('website')} />
          </label>
        </div>
        {state.at === 'stopped' && (
          <p role="alert" className="s-form-problem">
            {state.message}
          </p>
        )}
        <button type="submit" className="s-button" disabled={!picked} aria-disabled={state.at === 'sending'}>
          {state.at === 'sending' ? words.booking : words.book}
        </button>
        <p className="s-form-foot">{words.foot}</p>
      </form>
    </div>
  );
}

const Field = ({ name, label, children }) => (
  <div className="s-field">
    <label htmlFor={`b-${name}`}>{label}</label>
    {children}
  </div>
);
