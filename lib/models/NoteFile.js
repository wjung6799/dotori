import mongoose from 'mongoose';

// A picture or document placed in a note. The bytes are in Vercel Blob; the blob
// address is never sent to the browser. /api/admin/notes/files/[id] checks for an
// office login and passes the file through.
const noteFileSchema = new mongoose.Schema({
  name: { type: String, required: true },
  mime: { type: String, required: true },
  size: { type: Number, required: true },
  width: { type: Number, default: null },
  height: { type: Number, default: null },
  url: { type: String, required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.models.NoteFile || mongoose.model('NoteFile', noteFileSchema);
