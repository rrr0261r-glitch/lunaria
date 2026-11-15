import { Suspense } from 'react';
import HistoryView from './HistoryView';

export const metadata = { title: '記録 | LUNARIA' };

export default function HistoryPage() {
  return (
    <Suspense fallback={null}>
      <HistoryView />
    </Suspense>
  );
}
