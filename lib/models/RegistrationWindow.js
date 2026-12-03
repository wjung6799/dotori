import mongoose from 'mongoose';

// When families may ask for a group-class seat themselves. One row per term
// (Class.quarter), because the school opens a whole term at once rather than
// class by class. A term with no row is closed to family requests. Only the
// family's own ask is gated: the office places students whenever it likes.
// Date logic (Pacific start/end of day, open/closed) lives in lib/registration.js.
const registrationWindowSchema = new mongoose.Schema({
  quarter: { type: String, required: true, unique: true, trim: true }, // e.g. 'winter-2027'
  opensAt: { type: Date, required: true }, // 00:00 Pacific on the first day
  closesAt: { type: Date, required: true }, // 23:59:59.999 Pacific on the last day
  updatedBy: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now },
});

export default mongoose.models.RegistrationWindow ||
  mongoose.model('RegistrationWindow', registrationWindowSchema);
