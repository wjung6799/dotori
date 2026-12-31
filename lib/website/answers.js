// What somebody wrote into a form of the website, checked against the form as it is live.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MOST = { long: 5000 };

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const clean = (text) => text.normalize('NFC').replace(/[\u0000-\u0008\u000b-\u001f]/g, '');

/**
 * Returns { answers, wrong }: what was filled in, as [{ id, label, value, as }] in the words of the
 * visitor, and what is wrong by question. `words` are the ones of the page (./strings.js).
 */
export function readAnswers(form, values, words) {
  const answers = [];
  const wrong = {};
  for (const field of form.fields) {
    const given = values && Object.hasOwn(values, field.id) ? values[field.id] : undefined;
    const say = (problem) => (wrong[field.id] = `${field.label}${problem}`);
    let value;
    if (field.type === 'consent') value = given === true ? '✓' : '';
    else if (field.type === 'choices') {
      const all = Array.isArray(given) ? given.filter((v) => typeof v === 'string' && v) : [];
      if (all.some((v) => !field.options.includes(v))) say(words.wrong);
      value = [...new Set(all)].join(', ');
    } else {
      value = typeof given === 'string' ? clean(given) : '';
      value = field.type === 'long' ? value.trim() : oneLine(value);
    }
    if (!value) {
      if (field.required && !wrong[field.id]) say(words.needed);
      continue;
    }
    if (field.type !== 'choices' && value.length > (MOST[field.type] ?? 300)) say(words.long);
    else if (
      (field.type === 'email' && !EMAIL.test(value)) ||
      (field.type === 'phone' && (value.match(/\d/g)?.length ?? 0) < 7) ||
      (field.type === 'number' && !Number.isFinite(Number(value))) ||
      (field.type === 'date' && !DAY.test(value)) ||
      (field.type === 'choice' && !field.options.includes(value))
    )
      say(words.wrong);
    else
      answers.push({
        id: field.id,
        label: field.label,
        value: field.type === 'email' ? value.toLowerCase() : value,
        as: field.as ?? '',
      });
  }
  return { answers, wrong };
}
