import mongoose from 'mongoose';

// What a dashboard was at some point: every version that was live, and every
// draft that was turned down. Either can be brought back.
const dashboardVersionSchema = new mongoose.Schema(
  {
    dashboardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Dashboard', required: true },
    // Dashboard.version while it was live. 0 for a draft that never was.
    version: { type: Number, required: true },
    // { definition, by, via, with, summary, at, publishedBy, publishedAt }, as in Dashboard.live.
    body: { type: mongoose.Schema.Types.Mixed, required: true },
    discardedBy: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { minimize: false },
);

dashboardVersionSchema.index({ dashboardId: 1, at: -1 });

export default mongoose.models.DashboardVersion || mongoose.model('DashboardVersion', dashboardVersionSchema);
