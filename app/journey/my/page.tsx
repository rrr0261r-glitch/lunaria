import { Suspense } from 'react';
import MyJourney from './MyJourney';

export const metadata = { title: 'My Journey | LUNARIA' };

// ?id= で1つの旅を開く。useSearchParams を使う部分は Suspense で包む(Next.js 16: 本番ビルドで必須)
export default function MyJourneyPage() {
  return (
    <Suspense fallback={null}>
      <MyJourney />
    </Suspense>
  );
}
