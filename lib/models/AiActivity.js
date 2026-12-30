import mongoose from 'mongoose';

// What an AI connection did, one line per request, so the office can check which
// notes it changed and which school records it looked up. Kept for half a year.
const aiActivitySchema = new mongoose.Schema({
  connectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AiConnection', required: true },
  tool: { type: String, required: true },
  kind: { type: String, enum: ['read', 'write', 'school'], required: true },
  ok: { type: Boolean, default: true },
  summary: { type: String, default: '' }, // e.g. "Changed “Weekly plan”"
  link: { type: String, default: '' }, // where to see it in the console
  at: { type: Date, default: Date.now },
});

aiActivitySchema.index({ connectionId: 1, at: -1 });
aiActivitySchema.index({ at: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export default mongoose.models.AiActivity || mongoose.model('AiActivity', aiActivitySchema);
