import mongoose from 'mongoose';
// Relative, not '@/lib/…': scripts/ load this model with plain node.
import { TIMETABLE_DAYS, TIMETABLE_LEVELS, GRADE_BANDS, HHMM } from '../timetable.js';

const classSchema = new mongoose.Schema({
  name:        { type: String, required: true },
  category:    { type: String, required: true }, // reading, writing, math, korean, 1on1, summer
  quarter:     { type: String, required: true }, // e.g. 'fall-2025', 'winter-2026'
  schedule:    { type: String, default: '' },    // e.g. 'Saturdays 10–11am'
  description: { type: String, default: '' },
  price:          { type: Number, required: true }, // regular tuition (or min price for 1:1)
  priceMax:       { type: Number, default: null },  // set for range display (e.g. 1:1 lessons)
  earlyBirdPrice: { type: Number, default: null },  // null = no early bird
  // Books and materials, billed as their own invoice line rather than folded
  // into the tuition. The published sheet quotes them separately ("$695 plus
  // $30 materials fee"), and a family that reads one figure on the sheet and a
  // different one on the bill assumes the school got it wrong. 0 = materials
  // are inside the tuition, which is true of every class but Korean Phonics.
  materialsFee:   { type: Number, default: 0 },
  // Named pricing options beside the catalog price. When the office assigns a
  // seat it may pick one, and ONLY the invoice follows it — the class stays a
  // single catalog entry. This is where a family's negotiated 1:1 rate lives,
  // instead of a shadow class per price.
  priceOptions: {
    type: [
      new mongoose.Schema(
        {
          label: { type: String, required: true, trim: true },
          price: { type: Number, required: true, min: 1 },
        },
        { _id: false },
      ),
    ],
    default: [],
  },
  // Fixed fee added when a family pays this class online by card. A set dollar
  // amount per product, not a rate — see PAYMENT_ADJUSTMENT in lib/pricing.js.
  // null means "not set", and the 3% suggestion is used instead.
  onlineFeeCents: { type: Number, default: null },
  capacity:       { type: Number, default: 4 },
  // Legacy: links this class to a cell of the built-in Fall 2026 sheet on the
  // public Programs page, for its live seat count. That sheet still shows until
  // an admin picks a term for the timetable, so the key stays on old documents,
  // but the editor no longer offers it. See lib/literacySlots.js.
  scheduleKey:    { type: String, default: '' },
  // Where this class sits on the public weekly timetable, once the Programs
  // page is set to show its term (lib/publicSchedule.js). A list because some
  // entries meet more than once a week: the 1:1 lessons every weekday evening,
  // the Saturday semi-private lessons in five blocks. Empty = not on the
  // timetable. Separate from `schedule`, which invoices and the portal print.
  scheduleSlots: {
    type: [
      new mongoose.Schema(
        {
          day:   { type: String, required: true, enum: TIMETABLE_DAYS },
          start: { type: String, required: true, match: HHMM }, // 24-hour 'HH:MM'
          end:   { type: String, required: true, match: HHMM },
        },
        { _id: false },
      ),
    ],
    default: [],
  },
  // The cell's accent colour; also implies the grade badge when gradeBand is blank.
  level:          { type: String, enum: ['', ...TIMETABLE_LEVELS], default: '' },
  gradeBand:      { type: String, enum: ['', ...GRADE_BANDS], default: '' },
  // What the timetable cell says. Blank title → the class name; blank Korean →
  // the English. The note is the small line under the title ("w/ Mrs. Jung").
  scheduleTitle:   { type: String, default: '' },
  scheduleTitleKo: { type: String, default: '' },
  scheduleNote:    { type: String, default: '' },
  scheduleNoteKo:  { type: String, default: '' },
  // Who teaches it, as the cell prints it ("Mrs. Jung"). Its own line, apart
  // from the note, because a class can need both ("Advanced Gr. 3 – Gr. 5").
  // Blank = no teacher line; blank Korean → the English.
  scheduleTeacher:   { type: String, default: '' },
  scheduleTeacherKo: { type: String, default: '' },
  // Shows a "New" pill beside the grade badge. Per term: copying a term resets
  // it, since a class is not new in the term it was copied into.
  scheduleNew:     { type: Boolean, default: false },
  // Order among classes that start at the same time on the same day, lower
  // first. Only a tie-break: start time still decides everything else.
  scheduleOrder:   { type: Number, default: 0 },
  // Admin-entered enrolled count. When set (not null) it overrides the
  // automatic Enrollment tally on the public schedule.
  manualEnrolled: { type: Number, default: null },
  active:      { type: Boolean, default: true },
  createdAt:   { type: Date, default: Date.now },
});

export default mongoose.models.Class || mongoose.model('Class', classSchema);
