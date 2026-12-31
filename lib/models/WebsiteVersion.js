import mongoose from 'mongoose';

// What the draft of the website was after a change. Any of them can be brought back.
const websiteVersionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, unique: true },
    draft: { type: mongoose.Schema.Types.Mixed, required: true },
    // Which parts this change was about, as ids and names of settings.
    touched: { type: [String], default: [] },
    summary: { type: String, default: '' },
    by: { type: String, default: '' },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    via: { type: String, default: 'web' }, // web | mcp
    with: { type: String, default: '' }, // the AI app
    at: { type: Date, default: Date.now },
  },
  { minimize: false },
);

export default mongoose.models.WebsiteVersion || mongoose.model('WebsiteVersion', websiteVersionSchema);
