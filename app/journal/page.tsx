import type { Metadata } from 'next';
import { LunariaToday } from '../components/LunariaToday';

export const metadata: Metadata = { title: '今日を書く | LUNARIA' };

export default function JournalPage() {
  return <LunariaToday />;
}
