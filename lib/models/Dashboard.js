import mongoose from 'mongoose';

// A dashboard: which school records to read and how to show them. `live` is what
// the office sees. An AI never touches it; its work waits in `draft` until a
// person has looked and pressed Publish. See lib/workspace/dashboards.js.
//
// Both hold { definition, by, via, with, summary, at }, and `live` also
// { publishedBy, publishedAt }. The definition is { params, queries, layout },
// checked by lib/workspace/dashboard/check.js before it gets here.
const dashboardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    live: { type: mongoose.Schema.Types.Mixed, default: null },
    version: { type: Number, default: 0 }, // of `live`; 0 = never published
    draft: { type: mongoose.Schema.Types.Mixed, default: null },
    // Goes up with every change to `live` or `draft`, so nobody overwrites or
    // publishes something they have not seen.
    revision: { type: Number, default: 1 },
    updatedByName: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    trashedAt: { type: Date, default: null },
    trashedByName: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { minimize: false },
);

dashboardSchema.index({ trashedAt: 1, name: 1 });

export default mongoose.models.Dashboard || mongoose.model('Dashboard', dashboardSchema);
