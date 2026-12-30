// The school's records as dashboards and AI connections may see them. Everything here only reads.
//
// Only what is listed in SOURCES ever leaves the server. Left out on purpose: free-text notes on
// seats, bookings and invoices, survey answers, feedback, report cards, sign-in details, and
// anything that belongs to Stripe.
//
// Figures follow the console: families as the Families page lists them, seats as the timetable
// counts them, money as the Invoices page adds it up, days in the school's own time zone.

import dbConnect from '@/lib/db';
import User from '@/lib/models/User';
import Class from '@/lib/models/Class';
import Enrollment from '@/lib/models/Enrollment';
import Booking from '@/lib/models/Booking';
import Invoice from '@/lib/models/Invoice';
import Tutor from '@/lib/models/Tutor';
import TutorSchedule from '@/lib/models/TutorSchedule';
import { bookingSessionType } from '@/lib/bookingSession';
import { SITE_TIMEZONE } from '@/lib/slots';
import { nextTerm, previousTerm, termLabel, termOf, termOrder } from '@/lib/terms';
import { studentFinder } from './studentNames.js';

const title = (means) => ({ type: 'title', means });
const text = (means) => ({ type: 'text', means });
const number = (means) => ({ type: 'number', means });
const money = (means) => ({ type: 'number', format: 'currency', means });
const date = (means) => ({ type: 'date', means });
const yesNo = (means) => ({ type: 'checkbox', means });
/** `one`: at most one record is linked, so its fields read as plain values. */
const linkTo = (of, means) => ({ type: 'relation', of, one: true, means });
/** `as`: the field that tells the linked records apart, when their name does not. */
const linkToMany = (of, means, as) => ({ type: 'relation', of, one: false, as, means });
const choice = (options, means) => ({ type: 'select', options, means });
/** A choice whose colors mean something: paid is good, overdue is not. */
const state = (options, means) => ({ type: 'select', options, means, status: true });

// Choices in the order they should be listed, with the tone of the console's own labels.
const CATEGORY = [
  { name: 'Reading', slug: 'reading' },
  { name: 'Writing', slug: 'writing' },
  { name: 'Math', slug: 'math' },
  { name: 'Korean', slug: 'korean' },
  { name: '1:1', slug: '1on1' },
  { name: 'Summer Camp', slug: 'summer' },
];
const SEAT_STATUS = [
  { name: 'Pending', slug: 'pending', tone: 'warn' },
  { name: 'Paid', slug: 'paid', tone: 'ok' },
  { name: 'Refunded', slug: 'refunded', tone: 'mute' },
];
const SESSION_TYPE = [
  { name: 'Assessment', slug: 'assessment', tone: 'info' },
  { name: 'Semi-private', slug: 'semi_private', tone: 'ok' },
  { name: 'Private', slug: 'private', tone: 'warn' },
];
const SESSION_STATUS = [
  { name: 'Scheduled', slug: 'scheduled', tone: 'info' },
  { name: 'Completed', slug: 'completed', tone: 'ok' },
  { name: 'Cancelled', slug: 'cancelled', tone: 'mute' },
];
const INVOICE_STATUS = [
  { name: 'Draft', slug: 'draft', tone: 'mute' },
  { name: 'Open', slug: 'open', tone: 'warn' },
  { name: 'Processing', slug: 'processing', tone: 'info' },
  { name: 'Paid', slug: 'paid', tone: 'ok' },
  { name: 'Void', slug: 'void', tone: 'mute' },
];
const PAYMENT_METHOD = [
  { name: 'Card', slug: 'card' },
  { name: 'Bank transfer', slug: 'ach' },
  { name: 'Offline', slug: 'offline' },
];

/**
 * What can be asked about. Terms and teachers get their choices from the records themselves. `main`
 * and `order` are what a list of these records shows and how it is sorted, `page` and `pageName`
 * where the office works with them.
 */
const SOURCES = {
  families: {
    name: 'Families',
    about: 'Family accounts, one row each. A second parent is listed with the family, not as another one.',
    page: '/admin',
    pageName: 'Families & records',
    main: ['name', 'students', 'phone', 'email'],
    order: ['name'],
    fields: {
      name: title("The parent's name"),
      email: text('Email they sign in with'),
      phone: text('Phone number'),
      second_parent: text('Name of the other parent, if they have their own login'),
      joined_on: date('Day the account was made'),
      students: linkToMany('students', 'Their children'),
      enrollments: linkToMany('enrollments', 'Class seats of their children, listed by class', 'class.name'),
      bookings: linkToMany('bookings', 'Tutoring sessions they booked, listed by time', 'starts'),
      invoices: linkToMany('invoices', 'Their invoices'),
    },
  },
  students: {
    name: 'Students',
    about: 'Children on family accounts, whether or not they take a class now.',
    page: '/admin',
    pageName: 'Families & records',
    main: ['name', 'grade', 'family', 'family.phone', 'family.email'],
    order: ['name'],
    fields: {
      name: title("The student's name"),
      grade: text('School grade, as the family typed it'),
      family: linkTo('families', 'Their family'),
      enrollments: linkToMany('enrollments', 'Their class seats, listed by class', 'class.name'),
      bookings: linkToMany('bookings', 'Their tutoring sessions, listed by time', 'starts'),
    },
  },
  classes: {
    name: 'Classes',
    about: 'Classes in the catalog, one row per class and term.',
    page: '/admin/classes',
    pageName: 'Class catalog',
    main: ['name', 'term', 'schedule', 'teacher', 'enrolled', 'capacity'],
    order: ['name'],
    fields: {
      name: title('Class name'),
      term: choice([], 'Term it runs in'),
      category: choice(CATEGORY, 'Subject'),
      schedule: text('When it meets, as families read it'),
      teacher: choice([], 'Who teaches it, as the timetable shows it'),
      price: money('Regular tuition for the term'),
      early_bird_price: money('Tuition for early registration, if there is one'),
      materials_fee: money('Books and materials, billed on top of tuition'),
      capacity: number('Seats. Empty for 1:1 classes, which have no seat limit'),
      enrolled: number(
        'Seats taken, as the public timetable shows them. The office can set this by hand, so count enrollments to see who is placed here',
      ),
      seats_left: number('Capacity less enrolled. Empty for 1:1 classes'),
      active: yesNo('Offered now. No once the office has deactivated it'),
      enrollments: linkToMany('enrollments', 'Students placed in it'),
    },
  },
  enrollments: {
    name: 'Enrollments',
    about: 'Class seats: one row per student and class. Leave out Refunded to count who is in a class.',
    page: '/admin',
    pageName: 'Families & records',
    main: ['name', 'class', 'class.schedule', 'family', 'status', 'tuition'],
    order: ['class', 'name'],
    fields: {
      name: title("The student's name"),
      student: linkTo('students', 'The student. Empty if the family account lists nobody by this name'),
      family: linkTo('families', 'Their family'),
      class: linkTo('classes', 'The class'),
      term: choice([], 'Term of the class'),
      category: choice(CATEGORY, 'Subject of the class'),
      status: state(SEAT_STATUS, 'Whether the seat is paid for'),
      tuition: money('What the seat costs, paid or not. For money received use invoices.collected'),
      day: text('Day chosen, for classes that run on several days'),
      enrolled_on: date('Day the student was placed'),
      paid_on: date('Day the seat was paid'),
    },
  },
  bookings: {
    name: 'Bookings',
    about: 'One-off and weekly tutoring sessions and free assessments. Classes are not in here.',
    page: '/admin/booking',
    pageName: 'Availability',
    main: ['name', 'starts', 'hours', 'teacher', 'type', 'status'],
    order: ['starts'],
    fields: {
      name: title("The student's name"),
      student: linkTo('students', 'The student. Empty if the family account lists nobody by this name'),
      family: linkTo('families', 'Their family'),
      teacher: choice([], 'The tutor'),
      type: choice(SESSION_TYPE, 'Kind of session'),
      status: state(
        SESSION_STATUS,
        'Scheduled stays, also after the session. Completed is one that a tutor wrote down afterwards, without a booking',
      ),
      starts: date('Date and time it starts'),
      hours: number('Length in hours'),
      subject: text('Subject'),
      booked_on: date('Day it was booked'),
    },
  },
  invoices: {
    name: 'Invoices',
    about: 'Bills to families. A draft has not been sent and is not owed yet.',
    page: '/admin/invoices',
    pageName: 'Invoices',
    main: ['number', 'family', 'student_names', 'status', 'total', 'due_on', 'paid_on'],
    order: ['due_on', 'number'],
    fields: {
      number: title('Invoice number'),
      family: linkTo('families', 'Who it is for'),
      students: linkToMany('students', 'The students on it'),
      student_names: text('Names of the students on it'),
      items: text('What it is for'),
      term: choice([], 'Term it is for'),
      status: state(INVOICE_STATUS, 'Processing means a bank transfer is on its way'),
      overdue: yesNo('Open, and its due date has passed'),
      total: money('Total before any card fee'),
      outstanding: money('Still owed: the total while the invoice is Open, otherwise 0'),
      collected: money('Received: what was paid, including any card fee, once it is Paid. Otherwise 0'),
      method: choice(PAYMENT_METHOD, 'How it was paid'),
      issued_on: date('Day it was made or sent'),
      due_on: date('Day it is due'),
      paid_on: date('Day it was paid'),
    },
  },
};

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SITE_TIMEZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});
/** 2026-03-09T16:30 on the school's clock. */
const momentOf = (value) => (value ? clock.format(new Date(value)).replace(' ', 'T') : null);
const dayOf = (value) => momentOf(value)?.slice(0, 10) ?? null;

const nameOf = (u) => [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || u.email || '';
const dollars = (cents) => Math.round(Number(cents) || 0) / 100;
const optional = (value) => (value === null || value === undefined ? null : Number(value));
const slugged = (options, slug) => options.find((o) => o.slug === slug)?.name ?? null;

function group(list, keyOf) {
  const map = new Map();
  for (const item of list) {
    const key = keyOf(item);
    if (key === null) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(String(item._id));
  }
  return (key) => map.get(String(key)) ?? [];
}

async function records() {
  await dbConnect();
  const [users, classes, enrollments, bookings, invoices, tutors, slots] = await Promise.all([
    User.find({ role: 'family' })
      .select('email name firstName lastName phone students familyId createdAt')
      .sort({ _id: 1 })
      .lean(),
    Class.find()
      .select(
        'name category quarter schedule price earlyBirdPrice materialsFee capacity manualEnrolled scheduleTeacher active',
      )
      .lean(),
    Enrollment.find()
      .select('userId studentName classId quarter paymentStatus amountPaid enrolledAt paidAt dayChoice')
      .sort({ enrolledAt: 1 })
      .lean(),
    Booking.find()
      .select(
        'userId studentName tutorId scheduleId isPrivate sessionType startAt endAt kind status subject createdAt',
      )
      .sort({ startAt: 1 })
      .lean(),
    Invoice.find()
      .select(
        'number userId studentName items.description items.studentName subtotalCents totalPaidCents status dueAt issuedAt paidAt paymentMethod quarter',
      )
      .sort({ issuedAt: 1 })
      .lean(),
    Tutor.find().select('name').sort({ sortOrder: 1, name: 1 }).lean(),
    TutorSchedule.find().select('capacity sessionType').lean(),
  ]);
  return { users, classes, enrollments, bookings, invoices, tutors, slots };
}

function rowsFrom({ users, classes, enrollments, bookings, invoices, tutors, slots }) {
  const families = users.filter((u) => !u.familyId);
  const known = new Set(families.map((u) => String(u._id)));
  const familyId = (record) => (known.has(String(record.userId)) ? [String(record.userId)] : []);

  const students = families.flatMap((u) =>
    (u.students ?? []).map((s) => ({ _id: s._id, name: s.name, grade: s.grade, userId: u._id })),
  );
  const finders = new Map(families.map((u) => [String(u._id), studentFinder(u.students ?? [])]));
  const studentOf = (record, name = record.studentName) => finders.get(String(record.userId))?.(name) ?? null;
  const studentId = (record, name) => {
    const student = studentOf(record, name);
    return student && String(student._id);
  };
  // The name on file, or as it was typed when no child of the family fits.
  const studentName = (record, name = record.studentName) => studentOf(record, name)?.name ?? name;
  const link = (id) => (id ? [id] : []);

  const partners = Map.groupBy(
    users.filter((u) => u.familyId),
    (u) => String(u.familyId),
  );
  const classById = new Map(classes.map((c) => [String(c._id), c]));
  const tutorById = new Map(tutors.map((t) => [String(t._id), t.name]));
  const slotById = new Map(slots.map((s) => [String(s._id), s]));

  const byFamily = (list) => group(list, (r) => String(r.userId));
  const byStudent = (list) => group(list, (r) => studentId(r));
  const familyStudents = byFamily(students);
  const [familySeats, familyBookings, familyInvoices] = [enrollments, bookings, invoices].map(byFamily);
  const [studentSeats, studentBookings] = [enrollments, bookings].map(byStudent);
  const classSeats = group(enrollments, (e) => String(e.classId));
  const held = group(
    enrollments.filter((e) => e.paymentStatus !== 'refunded'),
    (e) => String(e.classId),
  );

  const row = (record, name, props) => ({ id: String(record._id), title: name || '', props });
  return {
    families: families.map((u) =>
      row(u, nameOf(u), {
        email: u.email,
        phone: u.phone || null,
        second_parent: partners.get(String(u._id))?.map(nameOf).join(', ') ?? null,
        // Accounts made with a Google sign-in have no createdAt, but every id knows its moment.
        joined_on: dayOf(u.createdAt ?? u._id.getTimestamp()),
        students: familyStudents(u._id),
        enrollments: familySeats(u._id),
        bookings: familyBookings(u._id),
        invoices: familyInvoices(u._id),
      }),
    ),
    students: students.map((s) =>
      row(s, s.name, {
        grade: s.grade || null,
        family: [String(s.userId)],
        enrollments: studentSeats(s._id),
        bookings: studentBookings(s._id),
      }),
    ),
    classes: classes.map((c) => {
      const capacity = c.category === '1on1' ? null : Number(c.capacity) || null;
      const enrolled = c.manualEnrolled != null ? Number(c.manualEnrolled) || 0 : held(c._id).length;
      return row(c, c.name, {
        term: termLabel(c.quarter) || null,
        category: slugged(CATEGORY, c.category) ?? c.category,
        schedule: c.schedule || null,
        teacher: c.scheduleTeacher || null,
        price: optional(c.price),
        early_bird_price: optional(c.earlyBirdPrice),
        materials_fee: Number(c.materialsFee) || 0,
        capacity,
        enrolled,
        seats_left: capacity === null ? null : Math.max(0, capacity - enrolled),
        active: c.active !== false,
        enrollments: classSeats(c._id),
      });
    }),
    enrollments: enrollments.map((e) => {
      const cls = classById.get(String(e.classId));
      return row(e, studentName(e), {
        student: link(studentId(e)),
        family: familyId(e),
        class: link(cls && String(cls._id)),
        term: termLabel(e.quarter) || null,
        category: cls ? (slugged(CATEGORY, cls.category) ?? cls.category) : null,
        status: slugged(SEAT_STATUS, e.paymentStatus),
        tuition: Number(e.amountPaid) || 0,
        day: e.dayChoice || null,
        enrolled_on: dayOf(e.enrolledAt),
        paid_on: dayOf(e.paidAt),
      });
    }),
    bookings: bookings.map((b) => {
      const type = bookingSessionType(b, slotById.get(String(b.scheduleId)));
      return row(b, studentName(b), {
        student: link(studentId(b)),
        family: familyId(b),
        teacher: tutorById.get(String(b.tutorId)) ?? null,
        // A family that takes a whole semi-private slot is having a private lesson.
        type: slugged(SESSION_TYPE, type === 'buyout' ? 'private' : type),
        status: slugged(SESSION_STATUS, b.status),
        starts: momentOf(b.startAt),
        hours: Math.round(((new Date(b.endAt) - new Date(b.startAt)) / 3_600_000) * 100) / 100,
        subject: b.subject || null,
        booked_on: dayOf(b.createdAt),
      });
    }),
    invoices: invoices.map((i) => {
      const total = dollars(i.subtotalCents);
      const written = [
        ...String(i.studentName ?? '').split(', '),
        ...(i.items ?? []).map((item) => item.studentName),
      ].filter(Boolean);
      const names = [...new Set(written.map((name) => studentName(i, name)))];
      return row(i, i.number, {
        family: familyId(i),
        students: names.flatMap((name) => link(studentId(i, name))),
        student_names: names.join(', ') || null,
        items: (i.items ?? []).map((item) => item.description).join('; ') || null,
        term: termLabel(i.quarter) || null,
        status: slugged(INVOICE_STATUS, i.status),
        overdue: Boolean(i.status === 'open' && i.dueAt && new Date(i.dueAt) < new Date()),
        total,
        outstanding: i.status === 'open' ? total : 0,
        collected: i.status === 'paid' ? dollars(i.totalPaidCents) : 0,
        method: slugged(PAYMENT_METHOD, i.paymentMethod),
        issued_on: dayOf(i.issuedAt),
        due_on: dayOf(i.dueAt),
        paid_on: dayOf(i.paidAt),
      });
    }),
  };
}

/** Words that stand for a term, so a saved question moves on with the calendar. */
export const TERM_WORDS =
  'this_term, last_term and next_term go by the calendar; newest_term is the last term with classes in the catalog, term_before_newest the one before it';

/** All sources with their rows, ready for the query engine. */
export async function schoolSources() {
  const data = await records();
  const rows = rowsFrom(data);

  // Every term with a record, and the ones around today even without any, so that a filter on
  // "this term" always means something.
  const inUse = [data.classes, data.enrollments, data.invoices].flat().map((r) => r.quarter);
  const newest = data.classes.reduce(
    (last, c) => (termOrder(c.quarter) > termOrder(last) ? c.quarter : last),
    termOf(),
  );
  const words = {
    this_term: termOf(),
    last_term: previousTerm(termOf()),
    next_term: nextTerm(termOf()),
    newest_term: newest,
    term_before_newest: previousTerm(newest),
  };
  const terms = [...new Set([...inUse, ...Object.values(words)])]
    .filter(Boolean)
    .sort((a, b) => termOrder(a) - termOrder(b))
    .map((slug) => ({
      name: termLabel(slug),
      slug,
      also: Object.keys(words).filter((word) => words[word] === slug),
    }));
  // Everything a choice may be, plus whatever else the records say.
  const choices = (source, field, options) => {
    const names = new Set(options.map((o) => o.name));
    const extra = [...new Set(rows[source].map((r) => r.props[field]))].filter((v) => v && !names.has(v));
    return [...options, ...extra.sort().map((name) => ({ name }))];
  };

  return new Map(
    Object.entries(SOURCES).map(([id, source]) => {
      const properties = new Map(
        Object.entries(source.fields).map(([field, spec]) => [
          field,
          {
            ...spec,
            id: field,
            ...(spec.type === 'select'
              ? {
                  options: choices(
                    id,
                    field,
                    field === 'term'
                      ? terms
                      : id === 'bookings' && field === 'teacher'
                        ? data.tutors.map((t) => ({ name: t.name }))
                        : spec.options,
                  ),
                }
              : {}),
          },
        ]),
      );
      return [
        id,
        {
          id,
          name: source.name,
          about: source.about,
          page: source.page,
          pageName: source.pageName,
          main: source.main,
          order: source.order,
          properties,
          rows: rows[id],
          byId: new Map(rows[id].map((r) => [r.id, r])),
        },
      ];
    }),
  );
}
