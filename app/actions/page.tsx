import type { Metadata } from 'next';
import Link from 'next/link';
import { ChapterPage } from '../book/ChapterPage';
import styles from '../book/book.module.css';

export const metadata: Metadata = { title: '行動 | LUNARIA' };

export default function ActionsPage() {
  return (
    <ChapterPage
      title="行動"
      quote="あなたの物語の、次の一ページを。"
      description="こうなりたいと思う未来があるなら、その方向へ。いまの暮らしの中でできる一歩を、自分で選ぶ章です。"
    >
      <p className={styles.note}>Journey の Action Plan で、計画と次の一歩を見られます。</p>
      <div className={styles.chapterActions}>
        <Link className={styles.primaryLink} href="/journey">Journey を開く</Link>
        <Link className={styles.textLink} href="/journey/my">これまでの旅を見る</Link>
      </div>
    </ChapterPage>
  );
}
