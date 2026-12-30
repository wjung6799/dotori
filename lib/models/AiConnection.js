import mongoose from 'mongoose';

// An AI app that a member of staff has let in, and what it may do. It works as
// that person and stops working when it is disconnected, when they are no longer
// an office account, or when their password is reset. See lib/workspace/connections.js.
const aiConnectionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true }, // "Claude", or what the person called their key
  // 'app' signed in through our consent page; 'key' uses an access key pasted into it.
  kind: { type: String, enum: ['app', 'key'], required: true },
  // Where an app came back to after signing in: "claude.ai", or "this computer".
  returnsTo: { type: String, default: '' },
  // Reading notes and dashboards is always included.
  access: {
    write: { type: Boolean, default: false }, // notes, and drafts of dashboards
    school: { type: Boolean, default: false }, // look up families, classes, invoices …
  },
  // Only the SHA-256 of a key is stored. The last characters are kept so that a
  // person can tell which key is which.
  keyHash: { type: String },
  keyEnd: { type: String, default: '' },
  expiresAt: { type: Date, default: null }, // keys only
  lastUsedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

aiConnectionSchema.index({ keyHash: 1 }, { unique: true, sparse: true });
aiConnectionSchema.index({ revokedAt: 1, createdAt: -1 });

export default mongoose.models.AiConnection || mongoose.model('AiConnection', aiConnectionSchema);
