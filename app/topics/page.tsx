import type { Metadata } from 'next';
import Link from 'next/link';
import { ChapterPage } from '../book/ChapterPage';
import styles from '../book/book.module.css';

export const metadata: Metadata = { title: 'トピック | LUNARIA' };

export default function TopicsPage() {
  return (
    <ChapterPage
      title="トピック"
      quote={<span id="weekly-theme">変化を感じてみる</span>}
      description="今日、いつもと少し違って感じたことはありますか。心に残った小さな変化から、書き始めてみましょう。"
    >
      <div className={styles.chapterActions}>
        <Link className={styles.primaryLink} href="/journal">今日を書く</Link>
        <Link className={styles.textLink} href="/explore">探索を開く</Link>
      </div>
    </ChapterPage>
  );
}
