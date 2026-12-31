import mongoose from 'mongoose';

// A request that a student join a group class. It comes either from an
// instructor (who knows who is ready for the next level) or from the family
// itself asking for a seat. Either way placing a seat bills a family and the
// office owns level placement, so the office approves before anything is
// charged. Approval creates the real Enrollment plus its Invoice.

const enrollmentRequestSchema = new mongoose.Schema({
  // Who raised it. Requests from before families could ask have no value
  // stored, and .lean() reads skip defaults, so readers treat missing as 'tutor'.
  source: { type: String, enum: ['tutor', 'family'], default: 'tutor' },

  // Null when the family asked for the seat themselves.
  tutorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tutor', default: null },
  tutorName: { type: String, default: '' }, // denormalized for the admin queue

  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  studentName: { type: String, required: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },

  note: { type: String, default: '' }, // why this student / the family's question, for the office

  // 'waitlist' is a request that is still alive but has no seat to go to: the
  // family asked for a class that was already full, or the office parked a
  // pending request there. It leaves the waitlist by being approved (a seat
  // opened), declined, or withdrawn by the family.
  status: {
    type: String,
    enum: ['pending', 'waitlist', 'approved', 'declined'],
    default: 'pending',
    index: true,
  },
  decidedBy: { type: String, default: '' },
  decidedAt: { type: Date, default: null },
  declineReason: { type: String, default: '' },
  // What the office told the family when it put the request on the waitlist
  // ("Two families are ahead of you"). Empty when the family joined a full
  // class's waitlist by itself.
  waitlistNote: { type: String, default: '' },
  waitlistedAt: { type: Date, default: null },
  // Set on approval so the queue can link through to what it produced.
  enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', default: null },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },

  createdAt: { type: Date, default: Date.now },
});

// One live request per student/class: re-requesting while one is pending or on
// the waitlist is a duplicate, but a declined request may be raised again. The
// routes check both statuses; this index serves the commoner pending lookup.
enrollmentRequestSchema.index(
  { userId: 1, studentName: 1, classId: 1, status: 1 },
  { partialFilterExpression: { status: 'pending' } },
);

export default mongoose.models.EnrollmentRequest ||
  mongoose.model('EnrollmentRequest', enrollmentRequestSchema);

// A request that still waits for an answer or a seat. Only one of these may
// exist per student and class.
export const LIVE_REQUEST_STATUSES = ['pending', 'waitlist'];
