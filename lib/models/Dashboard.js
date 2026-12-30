import mongoose from 'mongoose';

// A dashboard: which school records to read and how to show them. `live` is what
// the office sees. An AI never touches it; its work waits in `draft` until a
// person has looked and pressed Publish. See lib/workspace/dashboards.js.
const dashboardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    // { params, queries, layout }, checked by lib/workspace/dashboard/check.js.
    live: { type: mongoose.Schema.Types.Mixed, default: null },
    version: { type: Number, default: 0 }, // of `live`; 0 = never published
    draft: { type: mongoose.Schema.Types.Mixed, default: null },
    // Counts every save of the draft, so two editors cannot overwrite each other.
    draftVersion: { type: Number, default: 0 },
    draftBy: { type: String, default: '' },
    draftVia: { type: String, enum: ['web', 'mcp'], default: 'web' },
    draftWith: { type: String, default: '' },
    draftSummary: { type: String, default: '' },
    draftAt: { type: Date, default: null },
    updatedByName: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    trashedAt: { type: Date, default: null },
    trashedByName: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { minimize: false },
);

dashboardSchema.index({ trashedAt: 1, updatedAt: -1 });

export default mongoose.models.Dashboard || mongoose.model('Dashboard', dashboardSchema);
