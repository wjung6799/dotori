import mongoose from 'mongoose';

// Site-wide switches the office sets from the portal, one document per key so
// adding a setting never needs a migration. The key is the _id.
//
// Keys in use:
//   publicScheduleQuarter  term slug ('winter-2027') whose catalog the public
//                          Programs timetable is built from; null/absent = the
//                          built-in Fall 2026 sheet. See lib/publicSchedule.js.
//   publicScheduleNote     optional line under the timetable heading, and
//   publicScheduleNoteKo   its Korean version.
//   publicScheduleHidden   true = the Programs page shows a "Coming soon"
//                          card in place of the timetable, whatever term is
//                          picked; absent/false = the timetable shows.
const siteSettingSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  value: { type: mongoose.Schema.Types.Mixed, default: null },
  updatedBy: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now },
});

export default mongoose.models.SiteSetting || mongoose.model('SiteSetting', siteSettingSchema);
