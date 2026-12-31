import mongoose from 'mongoose';

// A photo or document of the website. Unlike the files of notes these are
// public: visitors load them straight from Vercel Blob.
const websiteFileSchema = new mongoose.Schema({
  name: { type: String, required: true },
  mime: { type: String, required: true },
  size: { type: Number, required: true },
  width: { type: Number, default: null },
  height: { type: Number, default: null },
  url: { type: String, required: true },
  // Photos in a few widths, smallest first, so a phone does not load the one for a large screen.
  sizes: { type: [{ _id: false, w: Number, url: String }], default: [] },
  // The picture of a note this was copied from, so using it twice does not copy it twice.
  noteFileId: { type: mongoose.Schema.Types.ObjectId, ref: 'NoteFile', default: null, index: true },
  by: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.models.WebsiteFile || mongoose.model('WebsiteFile', websiteFileSchema);
