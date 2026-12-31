import mongoose from 'mongoose';

// The public website. There is one, so there is one record. `draft` is what the
// office and AI apps change; visitors only ever get the release `liveId` names.
// See lib/website/server/website.js.
const websiteSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'website' },
    draft: { type: mongoose.Schema.Types.Mixed, required: true },
    // Of the draft. Goes up with every change, so nobody overwrites or
    // publishes something they have not seen.
    version: { type: Number, default: 1 },
    liveId: { type: mongoose.Schema.Types.ObjectId, ref: 'WebsiteRelease', default: null },
    // While false, visitors get the pages that are built into the app
    // (app/(site)). That is how it starts, and the way back in an emergency.
    on: { type: Boolean, default: false },
    updatedByName: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { minimize: false },
);

export default mongoose.models.Website || mongoose.model('Website', websiteSchema);
