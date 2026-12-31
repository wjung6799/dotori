// What the sidebar of the staff console lists besides the notes, and how much is waiting where.
import dbConnect from '@/lib/db';
import Dashboard from '@/lib/models/Dashboard';
import EnrollmentRequest from '@/lib/models/EnrollmentRequest';
import Invoice from '@/lib/models/Invoice';
import Message from '@/lib/models/Message';
import Tutor from '@/lib/models/Tutor';
import Website from '@/lib/models/Website';
import WebsiteInquiry from '@/lib/models/WebsiteInquiry';
import { loadWebsite } from '@/lib/website/server/website';

/** Names of the website's tables. Its whole draft, with every page and row, stays in the database. */
async function websiteTables() {
  const read = async () =>
    (
      await Website.aggregate([
        { $match: { _id: 'website' } },
        {
          $project: {
            tables: {
              $map: { input: '$draft.tables', as: 't', in: { id: '$$t.id', name: '$$t.name' } },
            },
          },
        },
      ])
    )[0]?.tables;
  const found = await read();
  if (found) return found;
  // Nobody has opened the website yet. Its tables start with what the school had before.
  await loadWebsite();
  return (await read()) ?? [];
}

export async function getDesk(actor) {
  await dbConnect();
  const [tables, dashboards, requests, bills, messages, inquiries, teaches] = await Promise.all([
    websiteTables(),
    Dashboard.find({ trashedAt: null }).select('name').sort({ name: 1 }).lean(),
    EnrollmentRequest.countDocuments({ status: 'pending' }),
    Invoice.countDocuments({ status: 'draft' }),
    Message.countDocuments({ status: 'new' }),
    WebsiteInquiry.countDocuments({ doneAt: null }),
    Tutor.exists({ userId: actor.userId }),
  ]);
  return {
    tables,
    dashboards: dashboards.map((d) => ({ id: String(d._id), name: d.name })),
    counts: { requests, bills, messages, inquiries },
    /** An admin with a tutor profile also gets the instructor's screens. */
    teaches: Boolean(teaches),
  };
}
