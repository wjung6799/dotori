import mongoose from 'mongoose';

// What somebody sent through a form of the website. The office also gets an
// email; this is the copy that cannot get lost in an inbox. AI apps do not see it.
const websiteInquirySchema = new mongoose.Schema({
  // Made up by the browser for one filled-in form, so sending it twice keeps it once.
  key: { type: String, required: true, unique: true },
  formId: { type: String, required: true },
  formName: { type: String, required: true },
  kind: { type: String, required: true }, // message | waitlist | diagnostic
  // Questions as they were asked, so a later change to the form does not garble old answers.
  answers: { type: [{ _id: false, label: String, value: String, as: String }], default: [] },
  page: { type: String, default: '' },
  // Whether the email to the office went out.
  emailed: { type: Boolean, default: false },
  doneAt: { type: Date, default: null },
  doneBy: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

websiteInquirySchema.index({ doneAt: 1, createdAt: -1 });

export default mongoose.models.WebsiteInquiry || mongoose.model('WebsiteInquiry', websiteInquirySchema);
