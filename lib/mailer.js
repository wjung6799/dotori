import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { termLabel } from '@/lib/terms';

// Email delivery. Prefer Resend (lets us send from a verified custom-domain
// address like noreply@dotorischool.org) when RESEND_API_KEY is set; otherwise
// fall back to SMTP (Gmail). Callers wrap sends in try/catch, so a missing/broken
// config never breaks the surrounding flow.
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT) || 465,
  secure: process.env.SMTP_SECURE !== 'false', // true by default
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// Resend sends from the verified domain; Gmail SMTP must send from the
// authenticated account (it rejects a mismatched From), so pick accordingly.
const FROM = resend
  ? process.env.EMAIL_FROM || 'Dotori School <noreply@dotorischool.org>'
  : `Dotori School <${process.env.SMTP_USER}>`;

// Escape user-supplied values before interpolating them into email HTML. Names,
// subjects, etc. can originate from unauthenticated input (the public diagnostic
// route), so this prevents HTML/link injection into recipients' inboxes.
function esc(s) {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
  );
}

// The owner is copied on every assessment (free diagnostic) lead, whether it
// came in through the message form or a booked slot, so nothing waits on the
// shared inbox. Overridable per environment; empty string disables the copy.
export const ASSESSMENT_CC =
  process.env.ASSESSMENT_CC_EMAIL === undefined
    ? 'wonjung@dotorischool.org'
    : process.env.ASSESSMENT_CC_EMAIL;

// Unified sender used by all templates below. `to` is one address or a list (a
// family with two parent logins gets one message addressed to both). `cc` is
// optional and dropped when it would duplicate a primary recipient.
async function deliver({ to, subject, html, cc, replyTo }) {
  const toKeys = new Set([].concat(to || []).map((a) => String(a).toLowerCase()));
  const ccList = [].concat(cc || []).filter((a) => a && !toKeys.has(a.toLowerCase()));
  const msg = { from: FROM, to, subject, html, ...(ccList.length ? { cc: ccList } : {}), ...(replyTo ? { replyTo } : {}) };
  if (resend) {
    const { error } = await resend.emails.send(msg);
    if (error) throw new Error(error.message || 'Resend send failed');
    return;
  }
  await transporter.sendMail(msg);
}

export async function sendReportNotification({ to, parentName, studentName, title, quarter, siteUrl }) {
  const profileUrl = `${siteUrl}/dashboard/reports`;
  await deliver({
    to,
    subject: `New Report Card Available – ${studentName}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${parentName},</p>
        <p>A new report card has been uploaded for <strong>${studentName}</strong>:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">Report</td>
            <td style="padding:8px 12px">${title}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Quarter</td>
            <td style="padding:8px 12px">${termLabel(quarter)}</td>
          </tr>
        </table>
        <p>
          <a href="${profileUrl}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            View Report Card
          </a>
        </p>
        <p style="font-size:13px;color:#888">
          Log in to your account and open <em>Reports &amp; feedback</em> to download the PDF.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}


// Where a family's reply goes when the note's instructor has no login email.
export const FEEDBACK_REPLY_FALLBACK =
  process.env.FEEDBACK_REPLY_EMAIL === undefined ? 'wonjung@dotorischool.org' : process.env.FEEDBACK_REPLY_EMAIL;

// A family answered a feedback note. The instructor gets the reply text itself
// (it is short and they need to act on it) plus a link to the thread.
export async function sendFeedbackReplyToTutor({ to, tutorName, parentName, studentName, className, text, siteUrl }) {
  const url = `${siteUrl}/tutor/feedback`;
  const where = [studentName, className].filter(Boolean).join(' · ');
  await deliver({
    to,
    subject: `${parentName || 'A family'} replied to your feedback${studentName ? ` for ${studentName}` : ''}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${esc(tutorName) || 'there'},</p>
        <p><strong>${esc(parentName) || 'A family'}</strong> replied to your note${where ? ` <span style="color:#888">(${esc(where)})</span>` : ''}:</p>
        <blockquote style="margin:12px 0;padding:10px 14px;background:#f5f5f5;border-left:3px solid #5b8a4a;white-space:pre-wrap">${esc(text)}</blockquote>
        <p>
          <a href="${url}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            Answer in the portal
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Automated notification.</p>
      </div>
    `,
  });
}

// The instructor answered a family's reply. Like the note itself, the text
// stays in the portal; the email is the nudge.
export async function sendFeedbackReplyToFamily({ to, parentName, tutorName, studentName, siteUrl }) {
  const url = `${siteUrl}/dashboard/reports`;
  await deliver({
    to,
    subject: `${tutorName || 'Your instructor'} answered your reply${studentName ? ` about ${studentName}` : ''}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${esc(parentName) || 'there'},</p>
        <p>${esc(tutorName) || 'Your instructor'} answered your reply${studentName ? ` about <strong>${esc(studentName)}</strong>` : ''}.</p>
        <p>
          <a href="${url}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            Read it
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Automated notification.</p>
      </div>
    `,
  });
}

// The office approved a seat. Deliberately carries no amount: the bill is
// reviewed separately and sent on its own (sendInvoiceIssued below).
export async function sendSeatConfirmed({
  to,
  parentName,
  studentName,
  className,
  schedule,
  quarter,
  invoiceToFollow,
  siteUrl,
}) {
  const row = (label, value) =>
    value
      ? `<tr>
           <td style="padding:8px 12px;background:#f9f6f2;font-weight:bold;width:30%">${label}</td>
           <td style="padding:8px 12px">${esc(value)}</td>
         </tr>`
      : '';
  await deliver({
    to,
    subject: `Seat confirmed: ${studentName} in ${className}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p><strong>${esc(studentName)}</strong> has a seat. Here are the details:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0;font-size:14px">
          ${row('Student', studentName)}
          ${row('Class', className)}
          ${row('Schedule', schedule)}
          ${row('Term', quarter)}
        </table>
        ${invoiceToFollow ? '<p>We will send your invoice in a separate email. There is nothing to pay yet.</p>' : ''}
        <p>
          <a href="${esc(siteUrl)}/dashboard/classes"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            See your classes
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// The office answered a seat request without giving the seat: it went on the
// waitlist, or it was declined. Carries the office's own words when it wrote
// any. Approval has its own message (sendSeatConfirmed above). The waitlist
// wording does not say the class is full: the office may hold a request for
// another reason (a teacher not confirmed yet) and says so in its own note.
export async function sendSeatRequestAnswered({
  to,
  parentName,
  studentName,
  className,
  answer, // 'waitlist' | 'declined'
  message,
  siteUrl,
}) {
  const waitlist = answer === 'waitlist';
  await deliver({
    to,
    subject: waitlist
      ? `${studentName} is on the waitlist for ${className}`
      : `About ${studentName}'s request for ${className}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        ${
          waitlist
            ? `<p><strong>${esc(studentName)}</strong> is on the waitlist for <strong>${esc(className)}</strong>. We will write as soon as a seat opens. There is nothing to pay while you wait.</p>`
            : `<p>We are sorry: we cannot offer <strong>${esc(studentName)}</strong> a seat in <strong>${esc(className)}</strong> this time.</p>`
        }
        ${
          message
            ? `<p style="background:#f9f6f2;border-left:4px solid #8b7355;padding:12px 16px;border-radius:4px;white-space:pre-wrap">${esc(message)}</p>`
            : ''
        }
        <p>
          <a href="${esc(siteUrl)}/dashboard/classes"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            See your requests
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// A family has been billed. This is the only nudge they get that money is owed,
// so it carries the line items, the total and a direct link into the portal
// where they settle it. A fee line only appears if one was actually charged.
export async function sendInvoiceIssued({
  to,
  parentName,
  studentName,
  invoiceNumber,
  summary,
  items = [],
  subtotalCents,
  cardTotalCents,
  dueAt,
  siteUrl,
}) {
  const money = (c) =>
    (c || 0) < 0
      ? '\u2212$' + (Math.abs(c) / 100).toLocaleString('en-US', {
          minimumFractionDigits: Math.abs(c) % 100 === 0 ? 0 : 2,
          maximumFractionDigits: 2,
        })
      : '$' + ((c || 0) / 100).toLocaleString('en-US', {
      minimumFractionDigits: (c || 0) % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  const payUrl = `${siteUrl}/dashboard/billing`;
  const due = dueAt
    ? new Date(dueAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;
  const feeCents = (cardTotalCents || 0) - (subtotalCents || 0);

  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #f0ede8">${esc(i.description)}${
          i.detail ? `<div style="color:#9b8b77;font-size:12px">${esc(i.detail)}</div>` : ''
        }</td>
        <td style="padding:8px 12px;border-bottom:1px solid #f0ede8;text-align:right;white-space:nowrap">${money(i.amountCents)}</td>
      </tr>`,
    )
    .join('');

  await deliver({
    to,
    subject: `Invoice ${invoiceNumber} from Dotori School${studentName ? ` — ${studentName}` : ''}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>
          Here is invoice <strong>${esc(invoiceNumber)}</strong>${
            studentName ? ` for <strong>${esc(studentName)}</strong>` : ''
          }${summary ? ` — ${esc(summary)}` : ''}.
        </p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0;font-size:14px">
          ${rows}
          <tr>
            <td style="padding:10px 12px;font-weight:bold">Total</td>
            <td style="padding:10px 12px;text-align:right;font-weight:bold;font-size:16px">${money(subtotalCents)}</td>
          </tr>
        </table>
        ${
          feeCents > 0
            ? `<p style="font-size:13px;color:#9b8b77">Pay by bank transfer in the portal at no extra cost. Paying by card adds a ${money(feeCents)} processing fee (${money(cardTotalCents)} by card).</p>`
            : ''
        }
        ${due ? `<p style="color:#6b5b47">Due <strong>${esc(due)}</strong>.</p>` : ''}
        <p>
          <a href="${payUrl}"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            View and pay the invoice
          </a>
        </p>
        <p style="font-size:13px;color:#888">
          Prefer to pay by Zelle or check? Just reply to this email and we will record it.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}


const usd = (c) =>
  '$' + ((c || 0) / 100).toLocaleString('en-US', {
    minimumFractionDigits: (c || 0) % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

// Someone asked to reset their password. The link is single-use and expires,
// and the email says so — plus what to do if they never asked.
export async function sendPasswordReset({ to, parentName, resetUrl }) {
  await deliver({
    to,
    subject: 'Reset your Dotori School password',
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>Someone asked to reset the password for this account. If that was you, the link below
        sets a new one. It works once and expires in an hour.</p>
        <p><a href="${resetUrl}"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            Set a new password
          </a></p>
        <p style="font-size:13px;color:#888">If you did not ask for this, you can ignore this
        email — your password has not changed, and the link dies on its own.</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// The password actually changed. Sent because an account change the owner did
// not make should never be something they find out about later.
export async function sendPasswordChanged({ to, parentName, siteUrl }) {
  await deliver({
    to,
    subject: 'Your Dotori School password was changed',
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>Your account password was just changed. If this was you, you are all set.</p>
        <p>If it was not you, reply to this email right away and we will secure the account
        together.</p>
        <p><a href="${siteUrl}/login"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            Log in
          </a></p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// The office cancelled a bill the family had already been sent. `seats` are the
// places that are still theirs, so a cancelled bill is not read as a lost seat.
export async function sendInvoiceCancelled({ to, parentName, invoiceNumber, amountCents, seats = [], message, siteUrl }) {
  await deliver({
    to,
    subject: `Invoice ${invoiceNumber} is cancelled`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>
          We cancelled invoice <strong>${esc(invoiceNumber)}</strong> for
          <strong>${usd(amountCents)}</strong>. Please disregard it. You do not need to pay it.
        </p>
        ${seats
          .map(
            (s) =>
              `<p><strong>${esc(s.studentName)}</strong>&rsquo;s seat in <strong>${esc(s.className)}</strong> is still confirmed.</p>`,
          )
          .join('')}
        ${message ? `<p style="white-space:pre-line">${esc(message)}</p>` : ''}
        <p><a href="${siteUrl}/dashboard/billing"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            See your billing
          </a></p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// A bank transfer against an invoice bounced days after the family walked away
// believing it was paid. The invoice has already reopened in the portal; this
// is how they find out without stumbling onto it.
export async function sendInvoicePaymentFailed({ to, parentName, invoiceNumber, amountCents, reason, siteUrl }) {
  await deliver({
    to,
    subject: `Your bank transfer for invoice ${invoiceNumber} did not go through`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>
          The <strong>${usd(amountCents)}</strong> bank transfer for invoice
          <strong>${esc(invoiceNumber)}</strong> was returned by your bank, so the invoice is open
          again and nothing was charged.
        </p>
        ${reason ? `<p style="color:#a3261a">${esc(reason)}</p>` : ''}
        <p>You can settle it any time — by bank transfer, by card, or by Zelle or check.</p>
        <p><a href="${siteUrl}/dashboard/billing"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            See your billing
          </a></p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// An online credit-pack purchase failed AFTER the family walked away believing
// it was done — which only happens with bank transfers, since a card declines
// on the spot. Without this email a bounced ACH purchase simply vanishes: no
// credits, no record, and nothing on the page to say why.
export async function sendCreditPurchaseFailed({ to, parentName, packName, amountCents, reason, siteUrl }) {
  await deliver({
    to,
    subject: `Your payment for ${packName} did not go through`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>
          The <strong>${usd(amountCents)}</strong> bank transfer for
          <strong>${esc(packName)}</strong> could not be completed, so no sessions were added and
          nothing was charged.
        </p>
        ${reason ? `<p style="color:#a3261a">${esc(reason)}</p>` : ''}
        <p>You can try again any time — by bank transfer or by card.</p>
        <p><a href="${siteUrl}/dashboard/credits"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            Buy sessions
          </a></p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// Sessions a family paid for are about to lapse. Sent because an expiry nobody
// warned you about is a trap, and the pricing FAQ promises the opposite.
export async function sendCreditsExpiring({
  to, parentName, sessions, tutorName, expiresAt, daysLeft, siteUrl,
}) {
  const when = new Date(expiresAt).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });
  const withWho = tutorName ? ` with ${esc(tutorName)}` : '';
  await deliver({
    to,
    subject:
      daysLeft <= 7
        ? `Last week to use your ${sessions} session${sessions === 1 ? '' : 's'}`
        : `Your ${sessions} session${sessions === 1 ? '' : 's'} expire on ${when}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>
          You have <strong>${sessions} session${sessions === 1 ? '' : 's'}</strong>${withWho}
          left, and they need to be used by <strong>${esc(when)}</strong> —
          ${daysLeft <= 7 ? 'that is less than a week away' : `about ${daysLeft} days from now`}.
        </p>
        <p>
          <a href="${siteUrl}/dashboard/booking"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            Book a session
          </a>
        </p>
        <p style="font-size:13px;color:#888">
          If the timing does not work, just reply — we extend once as a courtesy, and we would far
          rather keep your child learning than watch a package lapse.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

export async function sendBookingConfirmation({
  to,
  parentName,
  studentName,
  tutorName,
  whenLabel,
  subject,
  siteUrl,
}) {
  const profileUrl = `${siteUrl}/dashboard`;
  await deliver({
    to,
    subject: `Session booked – ${studentName} with ${tutorName}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${esc(parentName) || 'there'},</p>
        <p>Your tutoring session is confirmed:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">Student</td>
            <td style="padding:8px 12px">${esc(studentName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Instructor</td>
            <td style="padding:8px 12px">${esc(tutorName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">When</td>
            <td style="padding:8px 12px">${esc(whenLabel)}</td>
          </tr>${
            subject
              ? `
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Subject</td>
            <td style="padding:8px 12px">${esc(subject)}</td>
          </tr>`
              : ''
          }
        </table>
        <p>
          <a href="${profileUrl}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            View My Sessions
          </a>
        </p>
        <p style="font-size:13px;color:#888">
          Need to cancel? Cancellations made at least 12 hours before the session are refunded a session credit; cancellations within 12 hours are not refundable.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// Sent to the family when the school cancels a booking (admin cancel button).
export async function sendBookingCancellation({
  to,
  studentName,
  tutorName,
  whenLabel,
  subject,
}) {
  await deliver({
    to,
    subject: `Cancelled – ${studentName}'s ${subject || 'session'} on ${whenLabel}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>The following appointment has been <strong>cancelled</strong>:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">Student</td>
            <td style="padding:8px 12px">${esc(studentName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Instructor</td>
            <td style="padding:8px 12px">${esc(tutorName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">When</td>
            <td style="padding:8px 12px">${esc(whenLabel)}</td>
          </tr>${
            subject
              ? `
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Subject</td>
            <td style="padding:8px 12px">${esc(subject)}</td>
          </tr>`
              : ''
          }
        </table>
        <p>Questions? Just reply to this email or write to info@dotorischool.org.</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

export async function sendTutorBookingAlert({
  to,
  cc,
  tutorName,
  studentName,
  parentName,
  whenLabel,
  subject,
  siteUrl,
}) {
  const dashUrl = `${siteUrl}/tutor`;
  await deliver({
    to,
    cc,
    subject: `New booking – ${studentName} on ${whenLabel}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${esc(tutorName) || 'there'},</p>
        <p>A family just booked a session with you:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">Student</td>
            <td style="padding:8px 12px">${esc(studentName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Family</td>
            <td style="padding:8px 12px">${esc(parentName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">When</td>
            <td style="padding:8px 12px">${esc(whenLabel)}</td>
          </tr>${
            subject
              ? `
          <tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold">Subject</td>
            <td style="padding:8px 12px">${esc(subject)}</td>
          </tr>`
              : ''
          }
        </table>
        <p>
          <a href="${dashUrl}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            View in Dashboard
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Automated notification.</p>
      </div>
    `,
  });
}

// A family asked for a free diagnostic via the /diagnostic message form → alert
// the school so they can reach out and schedule. All user-supplied fields are
// escaped (this is fed by an unauthenticated public form).
export async function sendDiagnosticRequestAlert({
  to,
  cc,
  parentName,
  email,
  phone,
  studentName,
  track,
  message,
}) {
  const row = (label, value) =>
    value
      ? `<tr>
           <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">${label}</td>
           <td style="padding:8px 12px">${esc(value)}</td>
         </tr>`
      : '';
  await deliver({
    to,
    cc,
    subject: `Free Diagnostic Request – ${parentName}${studentName ? ` (${studentName})` : ''}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>A family requested a <strong>free diagnostic assessment</strong>:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          ${row('Parent', parentName)}
          ${row('Email', email)}
          ${row('Phone', phone)}
          ${row('Student', studentName)}
          ${row('Track', track)}
        </table>
        ${
          message
            ? `<p style="margin:16px 0 6px"><strong>Message</strong></p>
               <p style="background:#f9f9f9;border-left:4px solid #5b8a4a;padding:12px 16px;border-radius:4px;white-space:pre-wrap">${esc(message)}</p>`
            : ''
        }
        <p style="font-size:13px;color:#888">Reach out to ${esc(email)} to schedule their assessment.</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Submitted from the website diagnostic form.</p>
      </div>
    `,
  });
}

// A signed-in family asked for a seat in a group class → alert the office so the
// request does not sit unseen in the queue. Nothing is billed until someone
// approves it there. The note is free text from the family, so everything is
// escaped like the diagnostic alert above.
export async function sendEnrollmentRequestAlert({
  to,
  parentName,
  email,
  studentName,
  className,
  schedule,
  note,
  waitlist = false,
  siteUrl,
}) {
  const row = (label, value) =>
    value
      ? `<tr>
           <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">${label}</td>
           <td style="padding:8px 12px">${esc(value)}</td>
         </tr>`
      : '';
  const queueUrl = `${siteUrl}/admin/requests`;
  await deliver({
    to,
    subject: `${waitlist ? 'Waitlist' : 'Class request'} – ${studentName} → ${className}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        ${
          waitlist
            ? '<p>A family asked for a seat in a class that is <strong>full</strong>, so the request went on the <strong>waitlist</strong>:</p>'
            : '<p>A family asked for a <strong>seat in a group class</strong>:</p>'
        }
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          ${row('Parent', parentName)}
          ${row('Email', email)}
          ${row('Student', studentName)}
          ${row('Class', className)}
          ${row('Schedule', schedule)}
        </table>
        ${
          note
            ? `<p style="margin:16px 0 6px"><strong>Family&rsquo;s note</strong></p>
               <p style="background:#f9f9f9;border-left:4px solid #5b8a4a;padding:12px 16px;border-radius:4px;white-space:pre-wrap">${esc(note)}</p>`
            : ''
        }
        <p>
          <a href="${esc(queueUrl)}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            Review the request
          </a>
        </p>
        <p style="font-size:13px;color:#888">Nothing is billed until the request is approved.</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Submitted from the family portal.</p>
      </div>
    `,
  });
}

// A signed-in family wrote to the office from the portal → alert the office so
// the message does not sit unread. Subject and body are the family's own words,
// so everything is escaped.
export async function sendFamilyMessageAlert({ to, familyName, email, phone, subject, body, siteUrl }) {
  const row = (label, value) =>
    value
      ? `<tr>
           <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%">${label}</td>
           <td style="padding:8px 12px">${esc(value)}</td>
         </tr>`
      : '';
  const inboxUrl = `${siteUrl}/admin/messages`;
  await deliver({
    to,
    subject: `Message from ${familyName}: ${subject}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>A family sent a message from their portal:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          ${row('Family', familyName)}
          ${row('Email', email)}
          ${row('Phone', phone)}
          ${row('Subject', subject)}
        </table>
        <p style="background:#f9f9f9;border-left:4px solid #5b8a4a;padding:12px 16px;border-radius:4px;white-space:pre-wrap">${esc(body)}</p>
        <p>
          <a href="${esc(inboxUrl)}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            Answer it
          </a>
        </p>
        <p style="font-size:13px;color:#888">Answer in the staff console so the reply is saved with the message and shows in the family&rsquo;s portal.</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Sent from the family portal.</p>
      </div>
    `,
  });
}

// The office answered a family's message. The reply is also in their portal;
// this is how they learn it is there.
export async function sendFamilyMessageReply({ to, parentName, subject, reply, siteUrl }) {
  await deliver({
    to,
    subject: `Re: ${subject}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#8b7355">Dotori School</h2>
        <p>Hi ${esc(parentName)},</p>
        <p>The office answered your message &ldquo;${esc(subject)}&rdquo;:</p>
        <p style="background:#f9f6f2;border-left:4px solid #8b7355;padding:12px 16px;border-radius:4px;white-space:pre-wrap">${esc(reply)}</p>
        <p>
          <a href="${esc(siteUrl)}/dashboard/messages"
             style="display:inline-block;padding:10px 20px;background:#8b7355;color:#fff;text-decoration:none;border-radius:6px">
            See your messages
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · To write back, send a new message from your portal or reply to this email.</p>
      </div>
    `,
  });
}

// Parent-facing confirmation that their diagnostic request was received. This
// goes to an UNVERIFIED submitted address, so the greeting must not carry
// attacker-controlled linkable text; reduce parentName to a letters-only first
// name (no dots/slashes → nothing a mail client will auto-linkify).
export async function sendDiagnosticRequestConfirmation({ to, parentName }) {
  const safeFirst = String(parentName || '')
    .split(/\s+/)[0]
    .replace(/[^\p{L}'-]/gu, '')
    .slice(0, 40);
  await deliver({
    to,
    subject: `We got your request – Dotori School`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${esc(safeFirst) || 'there'},</p>
        <p>Thanks for reaching out! We've received your request for a <strong>free diagnostic assessment</strong> and will contact you within one business day to find a time that works.</p>
        <p>There's nothing to prepare, and no obligation.</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · 12721 NE Bel-Red Rd #220, Bellevue WA 98005 · Reply to this email with any questions.</p>
      </div>
    `,
  });
}

// Weekly heads-up for a standing recurring booking: newly booked sessions,
// any weeks we had to skip (full / not offered), and a paused note when the
// family has run out of sessions. Sent by the book route (on setup) and the
// book-recurring cron (as the window rolls forward).
export async function sendRecurringUpdate({
  to,
  parentName,
  studentName,
  tutorName,
  weeklyLabel,
  booked = [],
  skipped = [],
  paused = false,
  siteUrl,
}) {
  const scheduleUrl = `${siteUrl}/dashboard/booking`;

  const bookedHtml = booked.length
    ? `<p style="margin:16px 0 6px"><strong>Booked for ${studentName}:</strong></p>
       <ul style="margin:0 0 8px;padding-left:20px;color:#333">
         ${booked.map((b) => `<li style="padding:2px 0">${b.label}</li>`).join('')}
       </ul>`
    : '';

  const skippedHtml = skipped.length
    ? `<p style="margin:16px 0 6px"><strong>Couldn't book these weeks:</strong></p>
       <ul style="margin:0 0 8px;padding-left:20px;color:#a3261a">
         ${skipped
           .map(
             (s) =>
               `<li style="padding:2px 0">${s.label}: ${
                 s.reason === 'full' ? 'that session filled up' : 'not offered that week'
               }. <a href="${scheduleUrl}" style="color:#5b8a4a">Pick another day →</a></li>`,
           )
           .join('')}
       </ul>`
    : '';

  const pausedHtml = paused
    ? `<p style="background:#fdf3ec;border-left:4px solid #e8a87c;padding:12px 16px;border-radius:4px;margin:16px 0">
         Your weekly booking is <strong>paused</strong> because you're out of sessions. Add sessions to your
         account (Zelle) and it will automatically resume from where it left off.
       </p>`
    : '';

  await deliver({
    to,
    subject: paused
      ? `Weekly booking paused – ${studentName}`
      : `Your weekly sessions – ${studentName} with ${tutorName}`,
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${parentName || 'there'},</p>
        <p>Here's the latest on ${studentName}'s standing weekly session${
          weeklyLabel ? ` (<strong>${weeklyLabel}</strong>)` : ''
        } with ${tutorName}:</p>
        ${bookedHtml}
        ${skippedHtml}
        ${pausedHtml}
        <p style="margin-top:16px">
          <a href="${scheduleUrl}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            Manage My Sessions
          </a>
        </p>
        <p style="font-size:13px;color:#888">
          You can cancel a single week or the whole weekly booking anytime from your schedule page.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

export async function sendOrderConfirmation({ to, firstName, order, siteUrl }) {
  const statusUrl = `${siteUrl}/order-status?token=${order.lookupToken}`;
  const orderId = order.lookupToken.slice(0, 8).toUpperCase();

  const itemsHtml = order.items
    .map(
      (i) =>
        `<tr>
       <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0">${i.productName}${i.variantLabel ? ' – ' + i.variantLabel : ''}</td>
       <td style="padding:8px 12px;text-align:center;border-bottom:1px solid #f0f0f0">${i.quantity}</td>
       <td style="padding:8px 12px;text-align:right;border-bottom:1px solid #f0f0f0">$${(i.unitPrice * i.quantity).toFixed(2)}</td>
     </tr>`,
    )
    .join('');

  await deliver({
    to,
    subject: `Order Confirmed – Dotori School (#${orderId})`,
    html: `
      <div style="font-family:sans-serif;max-width:580px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${firstName},</p>
        <p>Thank you for your order! We've received your payment and your order is being prepared.</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0;border:1px solid #eee;">
          <thead>
            <tr style="background:#f5f5f5;">
              <th style="padding:8px 12px;text-align:left;font-weight:600">Item</th>
              <th style="padding:8px 12px;text-align:center;font-weight:600">Qty</th>
              <th style="padding:8px 12px;text-align:right;font-weight:600">Price</th>
            </tr>
          </thead>
          <tbody>${itemsHtml}</tbody>
          <tfoot>
            <tr><td colspan="2" style="padding:8px 12px;text-align:right;color:#888">Subtotal</td>
                <td style="padding:8px 12px;text-align:right">$${order.subtotal.toFixed(2)}</td></tr>
            <tr><td colspan="2" style="padding:8px 12px;text-align:right;color:#888">Shipping</td>
                <td style="padding:8px 12px;text-align:right">${order.shippingCost === 0 ? 'Free' : '$' + order.shippingCost.toFixed(2)}</td></tr>
            <tr><td colspan="2" style="padding:8px 12px;text-align:right;color:#888">Tax</td>
                <td style="padding:8px 12px;text-align:right">$${(order.taxAmount || 0).toFixed(2)}</td></tr>
            <tr style="font-weight:700;background:#f9f9f9">
              <td colspan="2" style="padding:10px 12px;text-align:right">Total</td>
              <td style="padding:10px 12px;text-align:right">$${order.total.toFixed(2)}</td></tr>
          </tfoot>
        </table>
        <p><strong>Shipping to:</strong><br>
          ${order.firstName} ${order.lastName}<br>
          ${order.address.line1}${order.address.line2 ? ', ' + order.address.line2 : ''}<br>
          ${order.address.city}, ${order.address.state} ${order.address.zip}
        </p>
        <p>
          <a href="${statusUrl}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            Track Your Order
          </a>
        </p>
        <p style="font-size:13px;color:#888">
          You'll receive another email when your order ships with tracking information.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

export async function sendShippingNotification({ to, firstName, order, siteUrl }) {
  const statusUrl = `${siteUrl}/order-status?token=${order.lookupToken}`;
  const trackingSection = order.trackingNumber
    ? `<p style="background:#f0f7ef;border-left:4px solid #5b8a4a;padding:12px 16px;border-radius:4px">
         <strong>Tracking Number:</strong> ${order.trackingNumber}${order.carrier ? ' (' + order.carrier + ')' : ''}<br>
         ${
           order.trackingUrl
             ? `<a href="${order.trackingUrl}" style="color:#5b8a4a;font-weight:600">Track your package →</a>`
             : ''
         }
       </p>`
    : '<p>Tracking information will be available shortly.</p>';

  await deliver({
    to,
    subject: `Your Dotori School Order Has Shipped!`,
    html: `
      <div style="font-family:sans-serif;max-width:580px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Hi ${firstName},</p>
        <p>Great news: your order is on its way! 📦</p>
        ${trackingSection}
        <p>
          <a href="${statusUrl}"
             style="display:inline-block;padding:10px 20px;background:#5b8a4a;color:#fff;text-decoration:none;border-radius:4px">
            View Order Status
          </a>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#aaa">Dotori School · Reply to this email if you have questions.</p>
      </div>
    `,
  });
}

// A filled-in form of the website, for the office. Answering the email answers the family.
// `answers` is [{ label, value }] in the order of the form.
export async function sendWebsiteMessage({ to, replyTo, form, from, answers }) {
  await deliver({
    to,
    replyTo,
    subject: `${form}: ${from}`.replace(/[\r\n]+/g, ' '),
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#333">
        <h2 style="color:#5b8a4a">Dotori School</h2>
        <p>Someone filled in <strong>${esc(form)}</strong> on the website:</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0">
          ${answers
            .map(
              ({ label, value }) => `<tr>
            <td style="padding:8px 12px;background:#f5f5f5;font-weight:bold;width:35%;vertical-align:top">${esc(label)}</td>
            <td style="padding:8px 12px;white-space:pre-wrap">${esc(value)}</td>
          </tr>`,
            )
            .join('')}
        </table>
        <p style="font-size:13px;color:#888">Reply to this email to write to ${esc(replyTo)}.</p>
      </div>
    `,
  });
}
