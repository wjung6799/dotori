import { Suspense } from 'react';
import Office from './Office';

export const metadata = { title: 'School office' };

export default function OfficePage() {
  return (
    <Suspense>
      <Office />
    </Suspense>
  );
}
