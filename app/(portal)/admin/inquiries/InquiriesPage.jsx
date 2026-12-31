'use client';

import { Inquiries } from '@/app/(studio)/admin/website/panels/Inside';
import { useDesk } from '../../desk/useDesk';

/** What families sent through the forms of the website. */
export default function InquiriesPage() {
  const { counts, refresh } = useDesk();
  return (
    <div className="ws desk-inquiries">
      <Inquiries waiting={counts.inquiries} onWaiting={() => void refresh()} Title="h1" />
    </div>
  );
}
