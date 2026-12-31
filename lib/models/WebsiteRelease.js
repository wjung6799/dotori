import mongoose from 'mongoose';

// Exactly what visitors get, fixed at the moment somebody asked to publish it.
// Without `publishedAt` it is waiting for a person to look. Once published it
// never changes, so going back to it is safe.
const websiteReleaseSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, unique: true },
    // What lib/website/compile.js made of `draft`.
    content: { type: mongoose.Schema.Types.Mixed, required: true },
    draft: { type: mongoose.Schema.Types.Mixed, required: true },
    draftVersion: { type: Number, required: true },
    // Of the content. The person publishing names the one they looked at.
    hash: { type: String, required: true },
    // The number of the earlier release this goes back to.
    restoredFrom: { type: Number, default: null },
    summary: { type: String, default: '' },
    by: { type: String, default: '' },
    via: { type: String, default: 'web' },
    with: { type: String, default: '' },
    at: { type: Date, default: Date.now },
    publishedBy: { type: String, default: '' },
    publishedAt: { type: Date, default: null },
  },
  { minimize: false },
);

websiteReleaseSchema.index({ publishedAt: -1 });

export default mongoose.models.WebsiteRelease || mongoose.model('WebsiteRelease', websiteReleaseSchema);
