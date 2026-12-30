// Dashboards to start with, so there is something useful before anybody has asked an AI for one.
// They are written the way an AI app writes them, and go through the same check when added. Dates
// and terms are named by words ("this_month", "newest_term"), so they keep up with the calendar.

const is = (field, value) => ({ field, op: 'equals', value });
const isNot = (field, value) => ({ field, op: 'not_equals', value });
const within = (field, value) => ({ field, op: 'within', value });
const all = (...and) => ({ and });
const sum = (field) => ({ fn: 'sum', field });

const overdueList = {
  source: 'invoices',
  fields: ['number', 'family', 'family.phone', 'outstanding', 'due_on'],
  filter: is('overdue', true),
  sort: ['due_on'],
};
const overdueTable = {
  component: 'Table',
  title: 'Overdue invoices',
  data: 'overdue_list',
  columns: ['family', { field: 'family_phone', label: 'Phone' }, 'number', 'outstanding', 'due_on'],
  empty: 'Nobody is late with a payment.',
};

const week = {
  id: 'week',
  name: 'This week',
  about: 'Tutoring in the next seven days, late payments, and who joined lately.',
  definition: {
    queries: {
      today: {
        source: 'bookings',
        filter: all(is('status', 'Scheduled'), within('starts', 'today')),
        aggregates: { sessions: 'count' },
      },
      next: {
        source: 'bookings',
        fields: ['starts', 'name', 'teacher', 'type'],
        filter: all(is('status', 'Scheduled'), within('starts', 'next_7_days')),
        sort: ['starts'],
      },
      overdue: {
        source: 'invoices',
        filter: is('overdue', true),
        aggregates: { owed: sum('outstanding'), invoices: 'count' },
      },
      overdue_list: overdueList,
      unpaid: {
        source: 'enrollments',
        filter: is('status', 'Pending'),
        aggregates: { seats: 'count', tuition: sum('tuition') },
      },
      joined: {
        source: 'families',
        filter: within('joined_on', 'last_30_days'),
        aggregates: { families: 'count' },
      },
      new_families: {
        source: 'families',
        fields: ['joined_on', 'name', 'students', 'phone'],
        filter: within('joined_on', 'last_30_days'),
        sort: ['-joined_on'],
      },
    },
    layout: [
      {
        component: 'Grid',
        columns: 4,
        children: [
          { component: 'Metric', label: 'Tutoring sessions today', data: 'today', field: 'sessions' },
          {
            component: 'Metric',
            label: 'Overdue',
            data: 'overdue',
            field: 'owed',
            note: 'Invoices: {overdue.invoices}',
          },
          {
            component: 'Metric',
            label: 'Class seats not paid yet',
            data: 'unpaid',
            field: 'seats',
            note: '{unpaid.tuition} in tuition',
          },
          { component: 'Metric', label: 'New families in 30 days', data: 'joined', field: 'families' },
        ],
      },
      {
        component: 'Grid',
        columns: 2,
        children: [
          {
            component: 'Agenda',
            title: 'Tutoring in the next 7 days',
            data: 'next',
            date: 'starts',
            label: 'name',
            detail: 'teacher',
            color: 'type',
            empty: 'No sessions are booked.',
          },
          {
            component: 'Table',
            title: 'New families',
            data: 'new_families',
            columns: ['name', 'students', 'phone', { field: 'joined_on', label: 'Joined' }],
            empty: 'Nobody new in the last 30 days.',
          },
        ],
      },
      overdueTable,
    ],
  },
};

const money = {
  id: 'money',
  name: 'Payments',
  about: 'What came in, what is still owed, and who is late.',
  definition: {
    params: { term: { type: 'select', label: 'Term', from: { source: 'invoices', field: 'term' } } },
    queries: {
      received: {
        source: 'invoices',
        filter: is('term', { param: 'term' }),
        aggregates: {
          this_month: { ...sum('collected'), filter: within('paid_on', 'this_month') },
          last_month: { ...sum('collected'), filter: within('paid_on', 'last_month') },
        },
      },
      open: {
        source: 'invoices',
        filter: all(is('status', 'Open'), is('term', { param: 'term' })),
        aggregates: {
          owed: sum('outstanding'),
          invoices: 'count',
          late: { ...sum('outstanding'), filter: is('overdue', true) },
          late_invoices: { fn: 'count', filter: is('overdue', true) },
        },
      },
      coming: {
        source: 'invoices',
        filter: all(is('status', 'Processing'), is('term', { param: 'term' })),
        aggregates: { total: sum('total'), invoices: 'count' },
      },
      months: {
        source: 'invoices',
        filter: all(within('paid_on', 'last_12_months'), is('term', { param: 'term' })),
        groupBy: [{ field: 'paid_on', bucket: 'month', fill: true }],
        aggregates: { received: sum('collected') },
      },
      statuses: {
        source: 'invoices',
        filter: all(
          { field: 'status', op: 'any_of', value: ['Open', 'Processing', 'Paid'] },
          is('term', { param: 'term' }),
        ),
        groupBy: ['status'],
        aggregates: { total: sum('total') },
      },
      methods: {
        source: 'invoices',
        filter: all(is('status', 'Paid'), is('term', { param: 'term' })),
        groupBy: ['method'],
        aggregates: { received: sum('collected') },
      },
      overdue_list: {
        ...overdueList,
        filter: all(is('overdue', true), is('term', { param: 'term' })),
      },
      due_soon: {
        source: 'invoices',
        fields: ['family', 'student_names', 'number', 'outstanding', 'due_on'],
        filter: all(is('status', 'Open'), within('due_on', 'next_30_days'), is('term', { param: 'term' })),
        sort: ['due_on'],
      },
    },
    layout: [
      {
        component: 'Grid',
        columns: 4,
        children: [
          {
            component: 'Metric',
            label: 'Received this month',
            data: 'received',
            field: 'this_month',
            compare: 'last_month',
            compareLabel: 'last month',
          },
          {
            component: 'Metric',
            label: 'Still owed',
            data: 'open',
            field: 'owed',
            note: 'Invoices: {open.invoices}',
          },
          {
            component: 'Metric',
            label: 'Of that, overdue',
            data: 'open',
            field: 'late',
            note: 'Invoices: {open.late_invoices}',
          },
          {
            component: 'Metric',
            label: 'Bank transfers on their way',
            data: 'coming',
            field: 'total',
            note: 'Invoices: {coming.invoices}',
          },
        ],
      },
      {
        component: 'BarChart',
        title: 'Received by month',
        note: 'By the day an invoice was paid, card fees included',
        data: 'months',
        x: 'paid_on',
        y: 'received',
        empty: 'No payments in the last 12 months.',
      },
      {
        component: 'Grid',
        columns: 2,
        children: [
          {
            component: 'ShareBar',
            title: 'Invoices by status',
            data: 'statuses',
            label: 'status',
            value: 'total',
          },
          {
            component: 'ShareBar',
            title: 'How families paid',
            data: 'methods',
            label: 'method',
            value: 'received',
          },
        ],
      },
      overdueTable,
      {
        component: 'Table',
        title: 'Due in the next 30 days',
        data: 'due_soon',
        columns: ['family', { field: 'student_names', label: 'Students' }, 'number', 'outstanding', 'due_on'],
        empty: 'No open invoice is due soon.',
      },
    ],
  },
};

const inTerm = is('term', { param: 'term' });
const seated = isNot('status', 'Refunded');
// Counted by name and family, because a family does not always list the child it writes down.
const child = 'concat({name}, " ", {family.email})';
const seats = {
  id: 'classes',
  name: 'Classes and seats',
  about: 'How full the classes are, where there is room, and which seats are not paid yet.',
  definition: {
    params: {
      term: {
        type: 'select',
        label: 'Term',
        from: { source: 'classes', field: 'term' },
        default: 'newest_term',
      },
    },
    queries: {
      students: {
        source: 'enrollments',
        filter: all(inTerm, seated),
        compute: { child },
        aggregates: { students: { fn: 'count_unique', field: 'child' }, seats: 'count' },
      },
      room: {
        source: 'classes',
        filter: all(inTerm, is('active', true), { field: 'capacity', op: 'is_not_empty' }),
        aggregates: {
          classes: 'count',
          taken: sum('enrolled'),
          capacity: sum('capacity'),
          left: sum('seats_left'),
          full: { fn: 'count', filter: { field: 'seats_left', op: 'lte', value: 0 } },
        },
      },
      unpaid: {
        source: 'enrollments',
        filter: all(inTerm, is('status', 'Pending')),
        aggregates: { seats: 'count', tuition: sum('tuition') },
      },
      by_class: {
        source: 'classes',
        fields: ['name', 'schedule', 'teacher', 'enrolled', 'capacity', 'seats_left'],
        filter: all(inTerm, is('active', true), { field: 'capacity', op: 'is_not_empty' }),
        sort: ['-enrolled', 'name'],
      },
      open_seats: {
        source: 'classes',
        fields: ['name', 'schedule', 'teacher', 'enrolled', 'capacity', 'seats_left'],
        filter: all(inTerm, is('active', true), { field: 'seats_left', op: 'gt', value: 0 }),
        sort: ['-seats_left', 'name'],
      },
      subjects: {
        source: 'enrollments',
        filter: all(inTerm, seated),
        groupBy: ['category'],
        aggregates: { seats: 'count' },
      },
      unpaid_list: {
        source: 'enrollments',
        fields: ['name', 'class', 'family', 'family.phone', 'tuition'],
        filter: all(inTerm, is('status', 'Pending')),
        sort: ['family', 'name'],
      },
    },
    layout: [
      {
        component: 'Grid',
        columns: 4,
        children: [
          {
            component: 'Metric',
            label: 'Students in classes',
            data: 'students',
            field: 'students',
            note: 'Seats in {param.term}: {students.seats}',
          },
          {
            component: 'Progress',
            label: 'Seats taken',
            data: 'room',
            value: 'taken',
            max: 'capacity',
            note: '1:1 classes have no seat limit and are left out',
          },
          {
            component: 'Metric',
            label: 'Full classes',
            data: 'room',
            field: 'full',
            note: 'of {room.classes}',
          },
          {
            component: 'Metric',
            label: 'Seats not paid yet',
            data: 'unpaid',
            field: 'seats',
            note: '{unpaid.tuition} in tuition',
          },
        ],
      },
      {
        component: 'Grid',
        columns: 2,
        children: [
          {
            component: 'BarChart',
            title: 'Seats taken by class',
            data: 'by_class',
            x: 'name',
            y: 'enrolled',
            horizontal: true,
            empty: 'No classes in this term.',
          },
          {
            component: 'ShareBar',
            title: 'Seats by subject',
            data: 'subjects',
            label: 'category',
            value: 'seats',
            empty: 'Nobody is placed in a class of this term.',
          },
        ],
      },
      {
        component: 'Table',
        title: 'Where there is room',
        data: 'open_seats',
        columns: ['name', 'schedule', 'teacher', 'enrolled', 'capacity', 'seats_left'],
        empty: 'No open seats in this term.',
      },
      {
        component: 'Table',
        title: 'Seats not paid yet',
        data: 'unpaid_list',
        columns: [
          { field: 'name', label: 'Student' },
          'class',
          'family',
          { field: 'family_phone', label: 'Phone' },
          'tuition',
        ],
        empty: 'No unpaid seats in this term.',
      },
    ],
  },
};

const inPeriod = [within('starts', { param: 'period' }), is('teacher', { param: 'teacher' })];
const notCancelled = isNot('status', 'Cancelled');
const tutoring = {
  id: 'tutoring',
  name: 'Tutoring',
  about: 'Sessions and hours by week, teacher and student, and what is booked next.',
  definition: {
    params: {
      period: {
        type: 'range',
        label: 'Period',
        default: 'this_month',
        options: ['this_week', 'next_week', 'last_month', 'this_month', 'next_month', 'this_year'],
      },
      teacher: { type: 'select', label: 'Teacher', from: { source: 'bookings', field: 'teacher' } },
    },
    queries: {
      totals: {
        source: 'bookings',
        filter: all(...inPeriod),
        compute: { child },
        aggregates: {
          sessions: { fn: 'count', filter: notCancelled },
          hours: { ...sum('hours'), filter: notCancelled },
          students: { fn: 'count_unique', field: 'child', filter: notCancelled },
          cancelled: { fn: 'count', filter: is('status', 'Cancelled') },
        },
      },
      weeks: {
        source: 'bookings',
        filter: all(...inPeriod, notCancelled),
        groupBy: [{ field: 'starts', bucket: 'week', fill: true }, 'type'],
        aggregates: { hours: sum('hours') },
      },
      teachers: {
        source: 'bookings',
        filter: all(...inPeriod, notCancelled),
        groupBy: ['teacher'],
        aggregates: { hours: sum('hours'), sessions: 'count' },
        sort: ['-hours'],
      },
      next: {
        source: 'bookings',
        fields: ['starts', 'name', 'teacher', 'type'],
        filter: all(
          is('status', 'Scheduled'),
          within('starts', 'next_7_days'),
          is('teacher', { param: 'teacher' }),
        ),
        sort: ['starts'],
      },
      by_student: {
        source: 'bookings',
        filter: all(...inPeriod, notCancelled),
        groupBy: ['name', 'family'],
        aggregates: { sessions: 'count', hours: sum('hours'), last: { fn: 'max', field: 'starts' } },
        sort: ['-hours', 'name'],
      },
    },
    layout: [
      {
        component: 'Grid',
        columns: 4,
        children: [
          { component: 'Metric', label: 'Sessions', data: 'totals', field: 'sessions' },
          { component: 'Metric', label: 'Hours', data: 'totals', field: 'hours' },
          { component: 'Metric', label: 'Students', data: 'totals', field: 'students' },
          { component: 'Metric', label: 'Cancelled', data: 'totals', field: 'cancelled' },
        ],
      },
      {
        component: 'BarChart',
        title: 'Hours by week',
        note: 'Weeks start on Monday',
        data: 'weeks',
        x: 'starts',
        y: 'hours',
        series: 'type',
        stacked: true,
        empty: 'No sessions in this period.',
      },
      {
        component: 'Grid',
        columns: 2,
        children: [
          {
            component: 'BarChart',
            title: 'Hours by teacher',
            data: 'teachers',
            x: 'teacher',
            y: 'hours',
            horizontal: true,
            empty: 'No sessions in this period.',
          },
          {
            component: 'Agenda',
            title: 'The next 7 days',
            data: 'next',
            date: 'starts',
            label: 'name',
            detail: 'teacher',
            color: 'type',
            empty: 'No sessions are booked.',
          },
        ],
      },
      {
        component: 'Table',
        title: 'Hours by student',
        data: 'by_student',
        columns: [
          { field: 'name', label: 'Student' },
          'family',
          'sessions',
          'hours',
          { field: 'last', label: 'Last session' },
        ],
        empty: 'No sessions in this period.',
      },
    ],
  },
};

export const READY_MADE = [week, money, seats, tutoring];
