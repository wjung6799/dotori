import mongoose from 'mongoose';

// A staff note. Notes live inside other notes (parentId), so the office can keep
// its paperwork as a tree. Only office accounts can open them; see
// lib/workspace/notes.js, which is the only place that writes here.
const noteSchema = new mongoose.Schema(
  {
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', default: null },
    // Order among its siblings. Gaps are left between numbers so that dropping a
    // note between two others changes one document, not the whole list.
    position: { type: Number, default: 0 },
    title: { type: String, default: '' },
    icon: { type: String, default: '' }, // one emoji
    wide: { type: Boolean, default: false },
    // Blocks as the editor writes them, cleaned by lib/workspace/blocks.js.
    content: { type: [mongoose.Schema.Types.Mixed], default: [] },
    text: { type: String, default: '' }, // the words in `content`, for search
    files: { type: [String], default: [] }, // NoteFile ids used in `content`
    // Counts changes to `content`. A save names the version it started from, and
    // is refused when somebody else (or an AI) saved in between.
    version: { type: Number, default: 1 },
    starredBy: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedByName: { type: String, default: '' },
    // 'mcp' when an AI client made the last change, and which connection it used.
    updatedVia: { type: String, enum: ['web', 'mcp'], default: 'web' },
    updatedWith: { type: String, default: '' },
    trashedAt: { type: Date, default: null },
    trashedByName: { type: String, default: '' },
    // The note that was put in the trash and took this one with it. Restoring
    // that note brings back exactly the same set.
    trashRoot: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Last change that shows in the sidebar: name, icon, place, star, trash.
    treeAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  // Blocks hold empty objects on purpose (props: {}, styles: {}); mongoose drops
  // those unless told not to.
  { minimize: false },
);

noteSchema.index({ trashedAt: 1, parentId: 1, position: 1 });
noteSchema.index({ trashRoot: 1 });
noteSchema.index({ treeAt: -1 });
noteSchema.index({ files: 1 });

export default mongoose.models.Note || mongoose.model('Note', noteSchema);
