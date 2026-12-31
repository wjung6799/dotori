// Answers families send through the forms of the website. Each is kept here first and then goes where
// its kind of form says: an email to the office, the 1:1 waitlist, or a diagnostic request.
//
// AI apps never see these. They hold names, phone numbers and what parents wrote about their children.
import dbConnect from '@/lib/db';
import {
  ASSESSMENT_CC,
  sendDiagnosticRequestAlert,
  sendDiagnosticRequestConfirmation,
  sendWebsiteMessage,
} from '@/lib/mailer';
import Waitlist from '@/lib/models/Waitlist';
import WebsiteInquiry from '@/lib/models/WebsiteInquiry';
import { check, rateLimit, record } from '@/lib/rate-limit';
import { invalid, notFound } from '@/lib/workspace/errors';
import { readAnswers } from '../answers.js';
import { stringsFor } from '../strings.js';
import { liveSite } from './live.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const OFFICE = 'info@dotorischool.org';

const no = (message, status = 400, more = {}) => ({ status, body: { ok: false, message, ...more } });
const yes = { status: 200, body: { ok: true } };

/** Joins the waitlist, unless the student is on it. Returns whether they were. */
async function joinWaitlist(said) {
  const spot = { program: '1on1', email: said.email, studentName: said.student.slice(0, 200) };
  if (await Waitlist.exists(spot)) return false;
  await Waitlist.create({
    ...spot,
    grade: said.grade.slice(0, 200),
    parentName: said.name.slice(0, 200),
    phone: said.phone,
    subject: said.subject.slice(0, 500),
  });
  return true;
}

async function tellOffice(kind, form, answers, said) {
  if (kind === 'diagnostic')
    return sendDiagnosticRequestAlert({
      to: process.env.CONTACT_EMAIL || OFFICE,
      cc: ASSESSMENT_CC,
      parentName: said.name.slice(0, 120),
      email: said.email,
      phone: said.phone,
      studentName: said.student?.slice(0, 120),
      track: said.track,
      // Questions the office added later have no place of their own in that email.
      message: [
        said.note,
        ...answers
          .filter((a) => !a.as || ['grade', 'subject'].includes(a.as))
          .map((a) => `${a.label}: ${a.value}`),
      ]
        .filter(Boolean)
        .join('\n'),
    });
  return sendWebsiteMessage({
    to: OFFICE,
    replyTo: said.email,
    form: form.name,
    from: `${said.name}${said.student ? ` (student: ${said.student})` : ''}`.slice(0, 200),
    answers,
  });
}

/** Takes one filled-in form. Returns { status, body } for the route. */
export async function takeInquiry({ form: formId, key, path, values, trap }, ip) {
  // A field people never see. Whoever fills it in is a program, and learns nothing.
  if (trap) return yes;
  const live = await liveSite();
  const form = live?.forms.find((f) => f.id === formId);
  const page = live?.content.pages.find((p) => p.path === path);
  const words = stringsFor(page?.language ?? live?.content.language ?? 'en');
  if (!form || typeof key !== 'string' || !/^[\w-]{10,60}$/.test(key)) return no(words.failed, 404);
  if (!rateLimit(`website:ip:${ip}`, { max: 10, windowMs: HOUR }).ok) return no(words.tooMany, 429);
  const { answers, wrong } = readAnswers(form, values, words);
  const [problem] = Object.values(wrong);
  if (problem) return no(problem, 400, { fields: wrong });
  const said = Object.fromEntries(answers.filter((a) => a.as).map((a) => [a.as, a.value]));
  const byEmail = `website:email:${said.email}`;
  if (!check(byEmail, { max: 5, windowMs: DAY }).ok) return no(words.tooMany, 429);

  // The same form sent again, after the answer to the first got lost: nothing happens twice.
  const kept = await WebsiteInquiry.findOne({ key }).lean();
  if (kept?.emailed || (kept && form.kind === 'waitlist')) return yes;
  if (!kept) {
    if (form.kind === 'waitlist' && !(await joinWaitlist(said))) return no(words.already, 409);
    try {
      await WebsiteInquiry.create({
        key,
        formId: form.id,
        formName: form.name,
        kind: form.kind,
        answers: answers.map(({ label, value, as }) => ({ label, value, as })),
        page: String(path ?? '').slice(0, 300),
      });
    } catch (error) {
      if (error?.code === 11000) return yes;
      throw error;
    }
  }
  record(byEmail, { windowMs: DAY });
  // The waitlist has its own page in the console, and no email so far.
  if (form.kind === 'waitlist') return yes;
  try {
    await tellOffice(form.kind, form, answers, said);
  } catch (error) {
    // It is kept, but nobody looks there without an email. So the family hears how to reach the office.
    console.error('Website form: the email to the office failed', error?.message || error);
    return no(words.mailFailed.replace('{email}', OFFICE), 502);
  }
  await WebsiteInquiry.updateOne({ key }, { $set: { emailed: true } });
  if (form.kind === 'diagnostic')
    await sendDiagnosticRequestConfirmation({ to: said.email, parentName: said.name }).catch((error) =>
      console.error('Website form: the confirmation to the parent failed', error?.message || error),
    );
  return yes;
}

// ── For the office ──────────────────────────────────────────────────────────

const isId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/.test(id);

export async function listInquiries() {
  await dbConnect();
  const found = await WebsiteInquiry.find().sort({ createdAt: -1 }).limit(300).lean();
  return found.map((i) => ({
    id: String(i._id),
    form: i.formName,
    kind: i.kind,
    answers: i.answers,
    page: i.page,
    emailed: i.emailed,
    at: i.createdAt,
    doneAt: i.doneAt,
    doneBy: i.doneBy,
  }));
}

export async function markInquiry(actor, id, done) {
  if (!isId(id)) throw notFound('inquiry');
  if (typeof done !== 'boolean') throw invalid('Say whether it is done.');
  await dbConnect();
  const set = done ? { doneAt: new Date(), doneBy: actor.name } : { doneAt: null, doneBy: '' };
  const found = await WebsiteInquiry.findByIdAndUpdate(id, { $set: set }).lean();
  if (!found) throw notFound('inquiry');
  return { id, ...set };
}

export async function deleteInquiry(id) {
  if (!isId(id)) throw notFound('inquiry');
  await dbConnect();
  await WebsiteInquiry.deleteOne({ _id: id });
  return { id };
}
