import mongoose from 'mongoose';

// What a note looked like after a change. A few minutes of typing by one person
// is one entry; every change an AI makes is its own entry, so it can be undone
// by itself.
const noteVersionSchema = new mongoose.Schema(
  {
    noteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', required: true },
    // Note.version at the time. 0 for a draft that lost in a conflict and never was the note.
    version: { type: Number, required: true },
    title: { type: String, default: '' },
    icon: { type: String, default: '' },
    content: { type: [mongoose.Schema.Types.Mixed], default: [] },
    files: { type: [String], default: [] },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    authorName: { type: String, default: '' },
    via: { type: String, enum: ['web', 'mcp'], default: 'web' },
    with: { type: String, default: '' }, // the AI connection's name
    summary: { type: String, default: '' }, // "Restored …", or the AI's own words
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { minimize: false },
);

noteVersionSchema.index({ noteId: 1, updatedAt: -1 });
noteVersionSchema.index({ files: 1 });

export default mongoose.models.NoteVersion || mongoose.model('NoteVersion', noteVersionSchema);
