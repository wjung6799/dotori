import mongoose from 'mongoose';

// A question a signed-in family sends the office from the portal, and the
// office's answer to it. One message, one answer: a family that wants to go on
// writes a new message. Filed on the family account (see lib/family.js), so
// both parents of a family read the same list.

const messageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Which parent's login wrote it, for the office to see who to greet.
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  authorName: { type: String, default: '' },

  subject: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, required: true, trim: true, maxlength: 4000 },

  // 'new' waits for the office. 'answered' has a reply the family can read.
  // 'closed' was settled without a written reply (by phone, or not a question).
  status: { type: String, enum: ['new', 'answered', 'closed'], default: 'new', index: true },

  reply: { type: String, default: '', maxlength: 4000 },
  repliedBy: { type: String, default: '' }, // admin name, for the record
  repliedAt: { type: Date, default: null },
  closedBy: { type: String, default: '' },
  closedAt: { type: Date, default: null },

  createdAt: { type: Date, default: Date.now },
});

messageSchema.index({ userId: 1, createdAt: -1 });
messageSchema.index({ status: 1, createdAt: 1 });

export default mongoose.models.Message || mongoose.model('Message', messageSchema);

export const MESSAGE_SUBJECT_MAX = 120;
export const MESSAGE_BODY_MAX = 4000;
