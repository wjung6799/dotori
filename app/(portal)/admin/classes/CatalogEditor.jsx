'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { defaultOnlineFeeCents, PAYMENT_ADJUSTMENT } from '@/lib/pricing';
import { TIMETABLE_DAYS, DAY_SHORT, MAX_SLOTS, describeSlots } from '@/lib/timetable';

// While fees are switched off there is nothing to set and nothing to show, so
// the field and the column note stay out of the way rather than sitting there
// at $0 inviting someone to fill them in.
// The per-class fixed fee is convenience-fee machinery; the percentage modes
// price at quoteFor() time and must not resurrect stored figures here.
const FEES_ON = PAYMENT_ADJUSTMENT.mode === 'convenience_fee';
import ClassRoster from './ClassRoster';

const QUARTERS = [
  ['fall-2025', 'Fall 2025'],
  ['winter-2026', 'Winter 2026'],
  ['spring-2026', 'Spring 2026'],
  ['summer-2026', 'Summer 2026'],
  ['fall-2026', 'Fall 2026'],
  ['winter-2027', 'Winter 2027'],
  ['spring-2027', 'Spring 2027'],
  ['summer-2027', 'Summer 2027'],
];

const CATEGORIES = [
  ['reading', 'Reading'],
  ['writing', 'Writing'],
  ['math', 'Math'],
  ['korean', 'Korean'],
  ['1on1', '1:1'],
  ['summer', 'Summer Camp'],
];

const quarterLabel = (q) => QUARTERS.find(([k]) => k === q)?.[1] || q;
const categoryLabel = (c) => CATEGORIES.find(([k]) => k === c)?.[1] || c;

const money = (n) =>
  n === null || n === undefined || n === ''
    ? '—'
    : '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

// Registration dates come back as plain "YYYY-MM-DD" Pacific days. Reading them
// as UTC midnight and formatting in UTC keeps a laptop in another time zone
// from showing the day before. "Dec 7", with the year only when it isn't this one.
const shortDay = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
  if (!m) return '';
  const y = Number(m[1]);
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]))).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
};

// The status pill for a term's registration period, from the server's state.
const regPill = (w) => {
  if (!w || w.state === 'unset') return { cls: 'warn', text: 'Not set' };
  if (w.state === 'open') return { cls: 'ok', text: 'Open now' };
  if (w.state === 'upcoming') return { cls: 'info', text: `Opens ${shortDay(w.opensOn)}` };
  return { cls: 'mute', text: `Closed ${shortDay(w.closesOn)}` };
};

// Compact date inputs: the shared .input class is full width, which would
// stretch each row across the card.
const DATE_INPUT = { width: 'auto', maxWidth: '100%', padding: '0.35rem 0.5rem', fontSize: '0.86rem' };

// Public timetable choices. The values are what lib/timetable.js accepts.
const LEVEL_OPTIONS = [
  ['', 'None'],
  ['acorn', 'Acorn'],
  ['sprout', 'Sprout'],
  ['sapling', 'Sapling'],
  ['oak', 'Oak'],
];
const GRADE_OPTIONS = [
  ['', 'Auto (from level)'],
  ['k1', 'K–1'],
  ['g23', 'Gr. 2–3'],
  ['g45', 'Gr. 4–5'],
  ['g68', 'Gr. 6–8'],
];

// The timetable section of the class form folds away: the form is long, and
// its summary line already says where the class sits.
const TT_BOX = {
  border: '1px solid var(--line)',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--surface-2)',
  padding: '0.6rem 0.85rem',
};
const TT_SUMMARY = { cursor: 'pointer', fontWeight: 700, color: 'var(--brown)', fontSize: '0.82rem' };

const BLANK = {
  name: '',
  category: 'reading',
  quarter: 'fall-2026',
  schedule: '',
  description: '',
  price: '',
  materialsFee: '',
  earlyBirdPrice: '',
  priceMax: '',
  onlineFee: '',
  capacity: 4,
  // No scheduleKey: it only links the built-in Fall 2026 sheet and is no
  // longer edited here. Leaving it out of the form means a save never sends
  // it, so a class that has one keeps it.
  manualEnrolled: '',
  active: true,
  // [{label, price}] — named per-family/per-arrangement rates the office can
  // pick at enrollment time. Only the invoice follows the pick.
  priceOptions: [],
  // Public timetable placement: [{ day, start, end }] with 24-hour times, plus
  // what the cell shows. No times = not on the timetable.
  scheduleSlots: [],
  level: '',
  gradeBand: '',
  scheduleTitle: '',
  scheduleTitleKo: '',
  scheduleNote: '',
  scheduleNoteKo: '',
  scheduleTeacher: '',
  scheduleTeacherKo: '',
  scheduleNew: false,
  // Tie-break among classes that start together; blank is 0.
  scheduleOrder: '',
};

// GET/PUT /api/admin/public-schedule's snapshot as the Public timetable card
// keeps it.
function pubFrom(data) {
  return {
    quarter: data.quarter ?? null,
    terms: data.terms || [],
    note: data.note || '',
    noteKo: data.noteKo || '',
    hidden: data.hidden === true,
  };
}

export default function CatalogEditor() {
  const [classes, setClasses] = useState(null); // null = loading
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null); // class id, 'new', or null
  const [form, setForm] = useState(BLANK);
  const [msg, setMsg] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  // Which class's roster is open. One at a time: each one fetches its own
  // enrollments, and opening every row would hammer the API for nothing.
  const [rosterFor, setRosterFor] = useState(null);

  const [copyFrom, setCopyFrom] = useState('');
  const [copyTo, setCopyTo] = useState('');

  // Registration periods, keyed by term. null = loading, false = failed: a
  // failed load must not show every term as "Not set" and invite a re-save.
  const [windows, setWindows] = useState(null);
  // Dates typed but not saved yet, per term: { opensOn, closesOn }.
  const [drafts, setDrafts] = useState({});
  // The period being saved or cleared, { q, action }. Kept apart from `busy` so
  // the class editor is never locked by it.
  const [regBusy, setRegBusy] = useState(null);

  // Which term the public Programs timetable shows: { quarter, terms, note,
  // noteKo } from the server, null = loading, false = failed. pubDraft is the
  // unsaved pick ('' = the built-in sheet), null when nothing has been changed.
  // noteDraft is the same for the line under the heading: { note, noteKo }.
  const [pub, setPub] = useState(null);
  const [pubDraft, setPubDraft] = useState(null);
  const [noteDraft, setNoteDraft] = useState(null);
  const [pubBusy, setPubBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/classes');
      if (!res.ok) throw new Error('Could not load the catalog.');
      const data = await res.json();
      setClasses(data.classes || []);
    } catch (err) {
      setClasses([]);
      setMsg({ type: 'err', text: err.message });
    }
  }, []);

  const loadWindows = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/registration-windows');
      if (!res.ok) throw new Error();
      const data = await res.json();
      const byTerm = {};
      for (const w of data.windows || []) byTerm[w.quarter] = w;
      setWindows(byTerm);
    } catch {
      setWindows(false);
    }
  }, []);

  useEffect(() => {
    load();
    loadWindows();
  }, [load, loadWindows]);

  const loadPub = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/public-schedule');
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPub(pubFrom(data));
    } catch {
      setPub(false);
    }
  }, []);

  // The "N of M classes placed" counts follow the catalog, so they are re-read
  // whenever the catalog is (after every save, hide, delete or copy).
  useEffect(() => {
    if (classes !== null) loadPub();
  }, [classes, loadPub]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // Timetable rows. A new row takes the last row's times on the next day,
  // since a class that meets more than once usually keeps its hour (the 1:1
  // lessons run 7:30 every weekday).
  const setSlot = (i, k, v) =>
    setForm((f) => ({ ...f, scheduleSlots: f.scheduleSlots.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  const addSlot = () =>
    setForm((f) => {
      const last = f.scheduleSlots[f.scheduleSlots.length - 1];
      const next = last
        ? {
            day: TIMETABLE_DAYS[Math.min(TIMETABLE_DAYS.indexOf(last.day) + 1, TIMETABLE_DAYS.length - 1)],
            start: last.start,
            end: last.end,
          }
        : { day: 'mon', start: '', end: '' };
      return { ...f, scheduleSlots: [...f.scheduleSlots, next] };
    });

  const removeSlot = (i) => setForm((f) => ({ ...f, scheduleSlots: f.scheduleSlots.filter((_, j) => j !== i) }));

  // The online fee follows the tuition unless someone has typed their own. It is
  // charged as a fixed dollar amount, so it has to be a real stored number
  // rather than a rate applied at checkout.
  function setPrice(v) {
    setForm((f) => {
      const autoBefore = f.price === '' ? '' : String(defaultOnlineFeeCents(Math.round(Number(f.price) * 100)) / 100);
      const untouched = f.onlineFee === '' || f.onlineFee === autoBefore;
      const nextAuto = v === '' ? '' : String(defaultOnlineFeeCents(Math.round(Number(v) * 100)) / 100);
      return { ...f, price: v, onlineFee: untouched ? nextAuto : f.onlineFee };
    });
  }

  function startNew() {
    setForm({ ...BLANK, quarter: filter === 'all' ? BLANK.quarter : filter });
    setEditing('new');
    setMsg(null);
  }

  function startEdit(c) {
    setForm({
      name: c.name || '',
      category: c.category || 'reading',
      quarter: c.quarter || 'fall-2026',
      schedule: c.schedule || '',
      description: c.description || '',
      price: c.price ?? '',
      priceOptions: (c.priceOptions || []).map((o) => ({ label: o.label, price: String(o.price) })),
      // 0 shows as blank: "no materials fee" and "no fee entered" are the same
      // thing here, and a literal 0 in the box is noise on every other class.
      materialsFee: c.materialsFee ? c.materialsFee : '',
      earlyBirdPrice: c.earlyBirdPrice ?? '',
      priceMax: c.priceMax ?? '',
      onlineFee: c.onlineFeeCents === null || c.onlineFeeCents === undefined ? '' : c.onlineFeeCents / 100,
      capacity: c.capacity ?? 4,
      manualEnrolled: c.manualEnrolled ?? '',
      active: c.active !== false,
      scheduleSlots: (c.scheduleSlots || []).map((s) => ({ day: s.day, start: s.start, end: s.end })),
      level: c.level || '',
      gradeBand: c.gradeBand || '',
      scheduleTitle: c.scheduleTitle || '',
      scheduleTitleKo: c.scheduleTitleKo || '',
      scheduleNote: c.scheduleNote || '',
      scheduleNoteKo: c.scheduleNoteKo || '',
      scheduleTeacher: c.scheduleTeacher || '',
      scheduleTeacherKo: c.scheduleTeacherKo || '',
      scheduleNew: c.scheduleNew === true,
      scheduleOrder: c.scheduleOrder ? String(c.scheduleOrder) : '',
    });
    setEditing(c._id);
    setMsg(null);
  }

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const payload = {
      ...form,
      price: form.price === '' ? 0 : Number(form.price),
      materialsFee: form.materialsFee === '' ? 0 : Number(form.materialsFee),
      // Blank means "use the automatic 3%"; the API recomputes it from the price.
      onlineFeeCents: form.onlineFee === '' ? '' : Math.round(Number(form.onlineFee) * 100),
      capacity: Number(form.capacity) || 1,
      manualEnrolled: form.manualEnrolled === '' ? null : Number(form.manualEnrolled),
      priceOptions: (form.priceOptions || [])
        .map((o) => ({ label: o.label.trim(), price: Number(o.price) }))
        .filter((o) => o.label && Number.isFinite(o.price) && o.price >= 1),
      // A row added and never filled in is dropped. A half-filled one is sent,
      // so the server can say what is missing instead of it vanishing.
      scheduleSlots: (form.scheduleSlots || []).filter((s) => s.start || s.end),
    };
    try {
      const isNew = editing === 'new';
      const res = await fetch(isNew ? '/api/admin/classes' : `/api/admin/classes/${editing}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      setEditing(null);
      setMsg({ type: 'ok', text: isNew ? 'Class added.' : 'Class updated.' });
      await load();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(c) {
    if (c.enrolledCount > 0) {
      setMsg({
        type: 'err',
        text: `${c.name} has ${c.enrolledCount} enrolled student${c.enrolledCount === 1 ? '' : 's'}. Deactivate it instead of deleting, so their records survive.`,
      });
      return;
    }
    if (!window.confirm(`Delete "${c.name}" (${quarterLabel(c.quarter)})? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/classes/${c._id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      setMsg({ type: 'ok', text: 'Class deleted.' });
      await load();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(c) {
    setBusy(true);
    try {
      await fetch(`/api/admin/classes/${c._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !c.active }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function copyTerm(e) {
    e.preventDefault();
    if (!copyFrom || !copyTo || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/classes/duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromQuarter: copyFrom, toQuarter: copyTo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Copy failed.');
      setMsg({
        type: 'ok',
        text: `Copied ${data.created} class${data.created === 1 ? '' : 'es'} into ${quarterLabel(copyTo)}${data.skipped ? `, skipped ${data.skipped} that already existed` : ''}. Check the prices before opening enrollment.`,
      });
      setFilter(copyTo);
      await load();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  // What a term's date inputs show: the unsaved edit if there is one, else the
  // stored period.
  const draftFor = (q) => {
    const saved = windows ? windows[q] : null;
    return drafts[q] || { opensOn: saved?.opensOn || '', closesOn: saved?.closesOn || '' };
  };

  const setDraft = (q, k, v) => setDrafts((d) => ({ ...d, [q]: { ...(d[q] || draftFor(q)), [k]: v } }));

  const dropDraft = (q) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[q];
      return next;
    });

  async function saveWindow(e, q) {
    e.preventDefault();
    if (regBusy) return;
    const d = draftFor(q);
    if (!d.opensOn || !d.closesOn) return;
    setRegBusy({ q, action: 'save' });
    setMsg(null);
    try {
      const res = await fetch('/api/admin/registration-windows', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quarter: q, opensOn: d.opensOn, closesOn: d.closesOn }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save the registration period.');
      const w = data.window || {};
      setMsg({
        type: 'ok',
        text: `${quarterLabel(q)} registration set: ${shortDay(w.opensOn)} to ${shortDay(w.closesOn)} (Pacific time).${w.state === 'open' ? ' Families can request seats now.' : ''}`,
      });
      dropDraft(q);
      await loadWindows();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setRegBusy(null);
    }
  }

  async function clearWindow(q) {
    if (regBusy) return;
    if (
      !window.confirm(
        `Clear the registration period for ${quarterLabel(q)}? Families will not be able to request a seat in ${quarterLabel(q)} until new dates are set.`,
      )
    ) {
      return;
    }
    setRegBusy({ q, action: 'clear' });
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/registration-windows?quarter=${encodeURIComponent(q)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not clear the registration period.');
      setMsg({ type: 'ok', text: `${quarterLabel(q)} registration cleared. The term is closed to family requests.` });
      dropDraft(q);
      await loadWindows();
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setRegBusy(null);
    }
  }

  // ── Public timetable ──
  const pubSaved = pub ? pub.quarter || '' : '';
  const pubChoice = pubDraft ?? pubSaved;
  const pubChanged = Boolean(pub) && pubChoice !== pubSaved;
  const noteSaved = { note: pub ? pub.note || '' : '', noteKo: pub ? pub.noteKo || '' : '' };
  const noteValue = noteDraft ?? noteSaved;
  const noteChanged =
    Boolean(pub) && (noteValue.note.trim() !== noteSaved.note || noteValue.noteKo.trim() !== noteSaved.noteKo);
  const setNote = (k, v) => setNoteDraft((d) => ({ ...(d ?? noteSaved), [k]: v }));

  // Every term with an active class, in QUARTERS order, with its placed count.
  // The term currently shown stays listed even if it has lost its classes, or
  // the select would quietly display something else.
  const pubTerms = useMemo(() => {
    if (!pub) return [];
    const counts = new Map(pub.terms.map((x) => [x.quarter, x]));
    const list = QUARTERS.map(([k]) => k).filter((k) => counts.get(k)?.total > 0);
    if (pub.quarter && !list.includes(pub.quarter)) list.push(pub.quarter);
    return list.map((q) => {
      const { total = 0, placed = 0 } = counts.get(q) || {};
      const detail = total
        ? `${placed} of ${total} class${total === 1 ? '' : 'es'} placed`
        : 'no active classes';
      return { quarter: q, placed, label: `${quarterLabel(q)} (${detail})` };
    });
  }, [pub]);

  const placedIn = (q) => pubTerms.find((x) => x.quarter === q)?.placed || 0;
  const classesText = (n) => `${n} class${n === 1 ? '' : 'es'}`;

  // The sentence under the control: what visitors see now, or will see once
  // the pick is saved. While the timetable is hidden it describes what comes
  // back when it is shown again.
  const pubOutcomeText = (() => {
    if (!pub) return '';
    if (!pubChoice) {
      return pubChanged
        ? 'After saving, visitors see the built-in Fall 2026 sheet again, and times placed in the catalog stop showing.'
        : 'Visitors see the Fall 2026 sheet built into the site. Times placed in the catalog do not show until a term is picked here.';
    }
    const n = placedIn(pubChoice);
    const term = quarterLabel(pubChoice);
    if (n === 0) {
      return `No active ${term} class is placed yet, so visitors ${pubChanged ? 'would see' : 'see'} “The schedule for this term is being finalized.” instead of a timetable.`;
    }
    return `Visitors ${pubChanged ? 'will see' : 'see'} the ${classesText(n)} placed for ${term}.`;
  })();
  const pubOutcome = pub && pub.hidden && pubOutcomeText ? `Once the timetable is shown again: ${pubOutcomeText}` : pubOutcomeText;

  async function savePub(e) {
    e.preventDefault();
    if (pubBusy || !(pubChanged || noteChanged)) return;
    const q = pubChoice || null;
    const term = q ? quarterLabel(q) : '';
    const n = q ? placedIn(q) : 0;
    // Switching the term changes the live public page, so say exactly what
    // changes before doing it. The line under the heading alone saves without
    // asking: it is one sentence, and the term stays as it is.
    if (pubChanged) {
      const question = q
        ? `Switch the public Programs page to ${term}? Visitors will see ${n ? `the ${classesText(n)} placed for ${term}` : 'no timetable yet, since no class is placed'} from their next page load.`
        : 'Switch the public Programs page back to the built-in Fall 2026 sheet? Visitors will see it from their next page load.';
      if (!window.confirm(question)) return;
    }
    setPubBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/public-schedule', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        // Only what changed, so a note-only save never re-sends the term.
        body: JSON.stringify({
          ...(pubChanged ? { quarter: q } : {}),
          ...(noteChanged ? { note: noteValue.note, noteKo: noteValue.noteKo } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save the timetable setting.');
      setPub(pubFrom(data));
      setPubDraft(null);
      setNoteDraft(null);
      const noteText = data.note || data.noteKo ? 'The line under the timetable heading is saved.' : 'The line under the timetable heading is cleared.';
      setMsg({
        type: 'ok',
        text: !pubChanged
          ? noteText
          : `${q ? `The Programs page now shows the ${term} timetable.` : 'The Programs page shows the built-in Fall 2026 sheet again.'}${noteChanged ? ` ${noteText}` : ''}`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setPubBusy(false);
    }
  }

  // Hide or show the whole timetable. Separate from Save: it flips the live
  // page on its own, so it asks first and goes straight through.
  async function toggleHidden() {
    if (pubBusy || !pub) return;
    const hide = !pub.hidden;
    const question = hide
      ? 'Hide the timetable on the public Programs page? Visitors will see a “Coming soon” card in its place from their next page load. Nothing in the catalog changes.'
      : 'Show the timetable on the public Programs page again? Visitors will see it from their next page load.';
    if (!window.confirm(question)) return;
    setPubBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/public-schedule', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hidden: hide }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save the timetable setting.');
      setPub(pubFrom(data));
      setMsg({
        type: 'ok',
        text: hide
          ? 'The timetable is hidden. The Programs page shows “Coming soon” in its place.'
          : 'The timetable is showing on the Programs page again.',
      });
    } catch (err) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setPubBusy(false);
    }
  }

  const shown = useMemo(() => {
    const list = classes || [];
    return filter === 'all' ? list : list.filter((c) => c.quarter === filter);
  }, [classes, filter]);

  // Active classes at $0 are the reason a family cannot pay online, so surface
  // them as a single actionable count rather than making someone scan the table.
  const unpriced = (classes || []).filter((c) => c.active && !(c.price > 0));

  const termsInUse = useMemo(() => {
    const seen = new Set((classes || []).map((c) => c.quarter));
    return QUARTERS.filter(([k]) => seen.has(k));
  }, [classes]);

  // Terms that get a registration row: every term with classes, plus any term
  // that still has a period stored (so a stale one can be seen and cleared).
  // A stored term missing from QUARTERS goes last rather than disappearing.
  const regTerms = useMemo(() => {
    const stored = windows ? Object.keys(windows) : [];
    const want = new Set([...termsInUse.map(([k]) => k), ...stored]);
    const known = QUARTERS.filter(([k]) => want.has(k)).map(([k]) => k);
    const extra = stored.filter((k) => !QUARTERS.some(([q]) => q === k)).sort();
    return [...known, ...extra];
  }, [termsInUse, windows]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Class catalog</h1>
          <p className="lede">
            Build a term, set tuition, and open it for enrollment in the family portal.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={startNew}>
          + New class
        </button>
      </div>

      {msg ? <div className={`notice ${msg.type}`}>{msg.text}</div> : null}

      {unpriced.length > 0 ? (
        <div className="notice warn">
          <strong>{unpriced.length}</strong> active class{unpriced.length === 1 ? ' has' : 'es have'} no
          price set. Families cannot pay for {unpriced.length === 1 ? 'it' : 'them'} online — the portal
          shows a “contact the school” message instead. Set a price above $0 to open card payment.
        </div>
      ) : null}

      {/* ── Editor ─────────────────────────────────────────────── */}
      {editing ? (
        <div className="card">
          <div className="card-head">
            <h2>{editing === 'new' ? 'New class' : 'Edit class'}</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>

          <form onSubmit={save}>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="cl-name">Class name</label>
                <input
                  id="cl-name"
                  required
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="Core Literacy (Acorn) - Mon"
                />
              </div>
              <div className="field">
                <label htmlFor="cl-sched">Schedule</label>
                <input
                  id="cl-sched"
                  value={form.schedule}
                  onChange={(e) => set('schedule', e.target.value)}
                  placeholder="Mon 4:30-5:50"
                />
                <p className="hint">
                  Writing two options as “Mon 4:30-5:50 or Wed 4:00-5:20” makes the portal ask the
                  parent to pick a day at enrollment.
                </p>
              </div>
            </div>

            <div className="grid-tight">
              <div className="field">
                <label htmlFor="cl-cat">Category</label>
                <select id="cl-cat" value={form.category} onChange={(e) => set('category', e.target.value)}>
                  {CATEGORIES.map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cl-q">Term</label>
                <select id="cl-q" value={form.quarter} onChange={(e) => set('quarter', e.target.value)}>
                  {QUARTERS.map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cl-cap">Capacity</label>
                <input
                  id="cl-cap"
                  type="number"
                  min="1"
                  value={form.capacity}
                  onChange={(e) => set('capacity', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="cl-manual">Seat count override</label>
                <input
                  id="cl-manual"
                  type="number"
                  min="0"
                  value={form.manualEnrolled}
                  onChange={(e) => set('manualEnrolled', e.target.value)}
                  placeholder="blank = count real enrollments"
                />
                <p className="hint">Use when students were enrolled outside the site.</p>
              </div>
            </div>

            <div className="grid-tight">
              <div className="field">
                <label htmlFor="cl-price">Tuition ($)</label>
                <input
                  id="cl-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="350"
                />
                <p className="hint">$0 means no online payment.</p>
              </div>
{FEES_ON ? (
              <div className="field">
                <label htmlFor="cl-fee">Online card fee ($)</label>
                <input
                  id="cl-fee"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.onlineFee}
                  onChange={(e) => set('onlineFee', e.target.value)}
                  placeholder="auto"
                />
                <p className="hint">
                  Fills in at 3% of tuition. Overwrite it, or clear it to go back to automatic.
                  Families who pay by Zelle or check are never charged it.
                </p>
              </div>
              ) : null}
              <div className="field">
                <label htmlFor="cl-materials">Materials ($)</label>
                <input
                  id="cl-materials"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.materialsFee}
                  onChange={(e) => set('materialsFee', e.target.value)}
                  placeholder="none"
                />
                <p className="hint">
                  Billed as its own line on the invoice, the way the tuition sheet quotes it.
                  Leave blank when books are included.
                </p>
              </div>
              <div className="field">
                <label htmlFor="cl-early">Early-bird ($)</label>
                <input
                  id="cl-early"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.earlyBirdPrice}
                  onChange={(e) => set('earlyBirdPrice', e.target.value)}
                  placeholder="optional"
                />
              </div>
              <div className="field">
                <label htmlFor="cl-max">Price ceiling ($)</label>
                <input
                  id="cl-max"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.priceMax}
                  onChange={(e) => set('priceMax', e.target.value)}
                  placeholder="for ranges, e.g. 1:1"
                />
              </div>
            </div>

            <div className="field">
              <label>Pricing options</label>
              <p className="hint" style={{ marginTop: 0 }}>
                Named rates the office can pick when assigning a seat — the invoice follows the
                pick, the class stays one entry. Leave empty to always bill the tuition above.
              </p>
              {(form.priceOptions || []).map((o, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.45rem' }}>
                  <input
                    className="finput"
                    style={{ flex: '1 1 180px' }}
                    value={o.label}
                    placeholder="e.g. Returning family"
                    onChange={(e) =>
                      set('priceOptions', form.priceOptions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                    }
                  />
                  <input
                    className="finput"
                    style={{ width: 110 }}
                    type="number"
                    min="1"
                    step="0.01"
                    value={o.price}
                    placeholder="$"
                    onChange={(e) =>
                      set('priceOptions', form.priceOptions.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => set('priceOptions', form.priceOptions.filter((_, j) => j !== i))}
                  >
                    remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => set('priceOptions', [...(form.priceOptions || []), { label: '', price: '' }])}
              >
                + Add pricing option
              </button>
            </div>

            <div className="field">
              <label htmlFor="cl-desc">Description</label>
              <textarea
                id="cl-desc"
                rows={3}
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="What families see on the class card in the portal."
              />
            </div>

            {/* Keyed by the class being edited, so opening another class starts
                folded again. No `required` on anything inside: a browser cannot
                point at an invalid field in a closed <details>, and the save
                would fail silently. The server names what is missing instead. */}
            <details className="field" key={`tt-${editing}`} style={TT_BOX}>
              <summary style={TT_SUMMARY}>
                Public timetable{' '}
                <span className="muted" style={{ fontWeight: 400 }}>
                  · {describeSlots(form.scheduleSlots) || 'not on the timetable'}
                </span>
              </summary>
              <p className="hint" style={{ marginTop: '0.5rem' }}>
                Where this class sits on the weekly timetable of the public Programs page, once that
                page is set to show this term (the “Public timetable” card below). No times means it
                is not on the timetable. The Schedule field above is separate: invoices and the
                portal print that one.
              </p>
              {form.scheduleSlots.map((s, i) => (
                <div
                  key={i}
                  style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.45rem' }}
                >
                  <select
                    aria-label={`Time ${i + 1}: day`}
                    style={DATE_INPUT}
                    value={s.day}
                    onChange={(e) => setSlot(i, 'day', e.target.value)}
                  >
                    {TIMETABLE_DAYS.map((d) => (
                      <option key={d} value={d}>{DAY_SHORT[d]}</option>
                    ))}
                  </select>
                  <input
                    type="time"
                    aria-label={`Time ${i + 1}: starts`}
                    style={DATE_INPUT}
                    value={s.start}
                    onChange={(e) => setSlot(i, 'start', e.target.value)}
                  />
                  <span className="muted small">to</span>
                  <input
                    type="time"
                    aria-label={`Time ${i + 1}: ends`}
                    style={DATE_INPUT}
                    value={s.end}
                    onChange={(e) => setSlot(i, 'end', e.target.value)}
                  />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeSlot(i)}>
                    remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={addSlot}
                disabled={form.scheduleSlots.length >= MAX_SLOTS}
              >
                + Add a time
              </button>

              <div className="grid-tight" style={{ marginTop: '0.9rem' }}>
                <div className="field">
                  <label htmlFor="cl-level">Level</label>
                  <select id="cl-level" value={form.level} onChange={(e) => set('level', e.target.value)}>
                    {LEVEL_OPTIONS.map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                  <p className="hint">Colours the cell.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-grade">Grade badge</label>
                  <select id="cl-grade" value={form.gradeBand} onChange={(e) => set('gradeBand', e.target.value)}>
                    {GRADE_OPTIONS.map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                  <p className="hint">Auto follows the level; no badge without one.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-title">Timetable title</label>
                  <input
                    id="cl-tt-title"
                    maxLength={80}
                    value={form.scheduleTitle}
                    onChange={(e) => set('scheduleTitle', e.target.value)}
                    placeholder={form.name || 'Core Literacy (Acorn)'}
                  />
                  <p className="hint">Blank shows the class name.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-title-ko">Korean title</label>
                  <input
                    id="cl-tt-title-ko"
                    maxLength={80}
                    value={form.scheduleTitleKo}
                    onChange={(e) => set('scheduleTitleKo', e.target.value)}
                    placeholder={form.scheduleTitle || form.name}
                  />
                  <p className="hint">Blank uses the English.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-teacher">Teacher</label>
                  <input
                    id="cl-tt-teacher"
                    maxLength={80}
                    value={form.scheduleTeacher}
                    onChange={(e) => set('scheduleTeacher', e.target.value)}
                    placeholder="e.g. Mrs. Jung"
                  />
                  <p className="hint">Shown under the title on the timetable. Blank shows no teacher.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-teacher-ko">Korean teacher name</label>
                  <input
                    id="cl-tt-teacher-ko"
                    maxLength={80}
                    value={form.scheduleTeacherKo}
                    onChange={(e) => set('scheduleTeacherKo', e.target.value)}
                    placeholder={form.scheduleTeacher}
                  />
                  <p className="hint">Blank uses the English.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-note">Note</label>
                  <input
                    id="cl-tt-note"
                    maxLength={80}
                    value={form.scheduleNote}
                    onChange={(e) => set('scheduleNote', e.target.value)}
                    placeholder="e.g. Advanced Gr. 3 – Gr. 5"
                  />
                  <p className="hint">Optional small line under the title.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-note-ko">Korean note</label>
                  <input
                    id="cl-tt-note-ko"
                    maxLength={80}
                    value={form.scheduleNoteKo}
                    onChange={(e) => set('scheduleNoteKo', e.target.value)}
                    placeholder={form.scheduleNote}
                  />
                  <p className="hint">Blank uses the English.</p>
                </div>
                <div className="field">
                  <label htmlFor="cl-tt-order">Order among classes at the same time</label>
                  <input
                    id="cl-tt-order"
                    type="number"
                    step={1}
                    min={-99}
                    max={99}
                    value={form.scheduleOrder}
                    onChange={(e) => set('scheduleOrder', e.target.value)}
                    placeholder="0"
                  />
                  <p className="hint">Lower first. Only matters when two classes start together.</p>
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                <input
                  type="checkbox"
                  checked={form.scheduleNew}
                  onChange={(e) => set('scheduleNew', e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Mark as New on the timetable
              </label>
              <p className="hint" style={{ marginBottom: 0 }}>
                A small “New” pill (“신규” in Korean) beside the grade badge. Copying the term clears it.
              </p>
            </details>

            <div className="field">
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => set('active', e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Active (visible to families)
              </label>
            </div>

            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editing === 'new' ? 'Add class' : 'Save changes'}
            </button>
          </form>
        </div>
      ) : null}

      {/* ── Registration periods ───────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>Registration periods</h2>
        </div>
        <p className="muted small" style={{ marginTop: 0 }}>
          Families can request a seat in a term only between these dates (Pacific time). A term with
          no dates is closed to requests; the office can always place students itself.
        </p>

        {classes === null || windows === null ? (
          <p className="muted small mb0">Loading…</p>
        ) : windows === false ? (
          <p className="muted small mb0">Could not load the registration periods. Refresh the page to try again.</p>
        ) : regTerms.length === 0 ? (
          <p className="muted small mb0">No terms yet. Add a class, then set when families can request seats.</p>
        ) : (
          <div>
            {regTerms.map((q) => {
              const saved = windows[q] || null;
              const d = draftFor(q);
              const pill = regPill(saved);
              const changed = d.opensOn !== (saved?.opensOn || '') || d.closesOn !== (saved?.closesOn || '');
              const working = regBusy?.q === q;
              return (
                <form className="row" key={q} onSubmit={(e) => saveWindow(e, q)}>
                  <span
                    className="main"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}
                  >
                    <span className="strong">{quarterLabel(q)}</span>
                    <span className={`pill ${pill.cls}`}>{pill.text}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      Opens
                      <input
                        type="date"
                        className="input"
                        style={DATE_INPUT}
                        value={d.opensOn}
                        onChange={(e) => setDraft(q, 'opensOn', e.target.value)}
                        disabled={working}
                      />
                    </label>
                    <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      Closes
                      <input
                        type="date"
                        className="input"
                        style={DATE_INPUT}
                        value={d.closesOn}
                        min={d.opensOn || undefined}
                        onChange={(e) => setDraft(q, 'closesOn', e.target.value)}
                        disabled={working}
                      />
                    </label>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={Boolean(regBusy) || !d.opensOn || !d.closesOn || !changed}
                    >
                      {working && regBusy.action === 'save' ? 'Saving…' : 'Save'}
                    </button>
                    {saved ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={Boolean(regBusy)}
                        onClick={() => clearWindow(q)}
                      >
                        {working && regBusy.action === 'clear' ? 'Clearing…' : 'Clear'}
                      </button>
                    ) : null}
                  </span>
                </form>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Public timetable ───────────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>Public timetable</h2>
          <a className="btn btn-ghost btn-sm" href="/programs" target="_blank" rel="noopener noreferrer">
            Open the Programs page ↗
          </a>
        </div>
        <p className="muted small" style={{ marginTop: 0 }}>
          The weekly timetable on the public Programs page. Pick a term and the page draws it from
          that term’s active classes, at the times set under “Public timetable” when you edit a
          class, with live seat counts.
        </p>

        {pub === null ? (
          <p className="muted small mb0">Loading…</p>
        ) : pub === false ? (
          <p className="muted small mb0">Could not load the timetable setting. Refresh the page to try again.</p>
        ) : (
          <>
            <div
              className="row"
              style={{
                alignItems: 'center',
                gap: '0.75rem',
                flexWrap: 'wrap',
                marginBottom: '0.9rem',
                padding: '0.6rem 0.8rem',
                borderRadius: 10,
                background: pub.hidden ? '#fdf3e4' : '#f3f7ef',
              }}
            >
              <span className="small" style={{ flex: '1 1 240px' }}>
                {pub.hidden ? (
                  <>
                    <strong>Hidden for now.</strong> Visitors see a “Coming soon” card where the
                    timetable goes. The settings below still apply once it is shown again.
                  </>
                ) : (
                  <>
                    <strong>Showing.</strong> Hide it to put a “Coming soon” card in its place
                    while the times are being finalized.
                  </>
                )}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={toggleHidden} disabled={pubBusy}>
                {pub.hidden ? 'Show the timetable' : 'Hide the timetable'}
              </button>
            </div>
            <form className="row" onSubmit={savePub}>
              <label
                className="small muted"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}
              >
                The Programs page shows
                <select
                  className="input"
                  style={DATE_INPUT}
                  value={pubChoice}
                  onChange={(e) => setPubDraft(e.target.value)}
                  disabled={pubBusy}
                >
                  <option value="">Built-in Fall 2026 sheet (not from the catalog)</option>
                  {pubTerms.map((x) => (
                    <option key={x.quarter} value={x.quarter}>{x.label}</option>
                  ))}
                </select>
              </label>
              {/* Full-width row inside the same form, so one Save covers both. */}
              <div style={{ flex: '1 1 100%' }}>
                <div className="grid-tight">
                  <div className="field mb0">
                    <label htmlFor="pub-note">Line under the heading</label>
                    <input
                      id="pub-note"
                      maxLength={160}
                      value={noteValue.note}
                      onChange={(e) => setNote('note', e.target.value)}
                      placeholder="e.g. Classes begin Monday, January 4 · 12-week quarter"
                      disabled={pubBusy}
                    />
                  </div>
                  <div className="field mb0">
                    <label htmlFor="pub-note-ko">Korean</label>
                    <input
                      id="pub-note-ko"
                      maxLength={160}
                      value={noteValue.noteKo}
                      onChange={(e) => setNote('noteKo', e.target.value)}
                      placeholder={noteValue.note || 'Blank uses the English'}
                      disabled={pubBusy}
                    />
                  </div>
                </div>
                <p className="muted small mb0" style={{ marginTop: '0.35rem' }}>
                  Optional. Shows under “Weekly Schedule · term” when a term is picked; the built-in
                  sheet never shows it. A blank Korean line uses the English.
                </p>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={pubBusy || !(pubChanged || noteChanged)}>
                {pubBusy ? 'Saving…' : 'Save'}
              </button>
            </form>
            <p className="muted small mb0" style={{ marginTop: '0.55rem' }}>{pubOutcome}</p>
          </>
        )}
      </div>

      {/* ── Catalog table ──────────────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>
            {filter === 'all' ? 'All terms' : quarterLabel(filter)}{' '}
            <span className="muted small">({shown.length})</span>
          </h2>
          <select
            className="input"
            style={{ width: 'auto' }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter by term"
          >
            <option value="all">All terms</option>
            {QUARTERS.map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>

        {classes === null ? (
          <div className="empty">
            <p>Loading the catalog…</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="empty">
            <span className="ico" aria-hidden="true">📚</span>
            <p>No classes in this term yet. Add one, or copy a previous term below.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Term</th>
                  <th>Schedule</th>
                  <th className="num">Tuition</th>
                  <th className="num">Seats</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => {
                  const taken = c.manualEnrolled ?? c.enrolledCount ?? 0;
                  const full = taken >= (c.capacity ?? 0);
                  const placed = describeSlots(c.scheduleSlots);
                  return (
                    <Fragment key={c._id}>
                    <tr>
                      <td>
                        <span className="strong">{c.name}</span>
                        <div className="muted small">{categoryLabel(c.category)}</div>
                      </td>
                      <td className="nowrap">{quarterLabel(c.quarter)}</td>
                      <td>
                        {c.schedule || <span className="muted">—</span>}
                        {/* Where the class sits on the public timetable, so an
                            unplaced class shows before its term goes live. */}
                        <div className="muted small">{placed ? `Timetable: ${placed}` : 'Not on timetable'}</div>
                      </td>
                      <td className="num">
                        {c.price > 0 ? (
                          <>
                            {money(c.price)}
                            {c.priceMax ? <span className="muted">–{money(c.priceMax)}</span> : null}
                            {c.materialsFee > 0 ? (
                              <div className="muted small">+{money(c.materialsFee)} materials</div>
                            ) : null}
                            {c.earlyBirdPrice ? (
                              <div className="muted small">early {money(c.earlyBirdPrice)}</div>
                            ) : null}
                            {FEES_ON ? (
                              <div className="muted small">
                                +{money((c.onlineFeeCents ?? defaultOnlineFeeCents(Math.round(c.price * 100))) / 100)} card fee
                              </div>
                            ) : null}
                          </>
                        ) : (
                          <span className="pill warn">No price</span>
                        )}
                      </td>
                      <td className="num">
                        {taken}/{c.capacity}
                        {c.manualEnrolled !== null && c.manualEnrolled !== undefined ? (
                          <div className="muted small">override</div>
                        ) : null}
                      </td>
                      <td>
                        {!c.active ? (
                          <span className="pill mute">Hidden</span>
                        ) : full ? (
                          <span className="pill err">Full</span>
                        ) : (
                          <span className="pill ok">Open</span>
                        )}
                      </td>
                      <td className="nowrap">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setRosterFor(rosterFor === c._id ? null : c._id)}
                        >
                          {rosterFor === c._id ? 'Hide students' : 'Students'}
                        </button>{' '}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(c)}>
                          Edit
                        </button>{' '}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => toggleActive(c)}
                          disabled={busy}
                        >
                          {c.active ? 'Hide' : 'Show'}
                        </button>{' '}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => remove(c)}
                          disabled={busy}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                    {rosterFor === c._id ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '0 0.7rem 0.9rem' }}>
                          <ClassRoster cls={c} onChanged={load} />
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Copy a term ────────────────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>Start a new term from an old one</h2>
        </div>
        <p className="muted small" style={{ marginTop: 0 }}>
          Copies every class in the source term — name, schedule, tuition, capacity, timetable
          placement — into the target term. Classes that already exist there by name are skipped, so
          running it twice is safe.
        </p>
        <form onSubmit={copyTerm} className="grid-tight" style={{ alignItems: 'end' }}>
          <div className="field mb0">
            <label htmlFor="cp-from">Copy from</label>
            <select id="cp-from" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} required>
              <option value="">Select a term…</option>
              {termsInUse.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field mb0">
            <label htmlFor="cp-to">Copy into</label>
            <select id="cp-to" value={copyTo} onChange={(e) => setCopyTo(e.target.value)} required>
              <option value="">Select a term…</option>
              {QUARTERS.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field mb0">
            <button type="submit" className="btn btn-accent" disabled={busy || !copyFrom || !copyTo}>
              Copy term
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
