import mongoose from 'mongoose';

// What an app that signed in holds: first a one-time code, then an access token
// for an hour at a time and a refresh token to get the next one. Only SHA-256
// hashes are stored. See lib/workspace/oauth.js.
const aiTokenSchema = new mongoose.Schema({
  hash: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['code', 'access', 'refresh'], required: true },
  clientId: { type: String, required: true },
  // Empty on a code until it is exchanged: that is when the connection is made.
  connectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AiConnection', default: null },
  // What the person agreed to, kept with the code until then.
  grant: { type: mongoose.Schema.Types.Mixed, default: null },
  usedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});

aiTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
aiTokenSchema.index({ connectionId: 1 });

export default mongoose.models.AiToken || mongoose.model('AiToken', aiTokenSchema);
