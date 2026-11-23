import type { Metadata } from 'next';
import Link from 'next/link';
import { ChapterPage } from '../book/ChapterPage';
import styles from '../book/book.module.css';

export const metadata: Metadata = { title: 'まだ未知のストーリー | LUNARIA' };

const areas = ['仕事', '人間関係', 'お金', '健康', '趣味', '知識／学び'];

export default function FuturePage() {
  return (
    <ChapterPage
      title="まだ未知のストーリー"
      quote="人生は一度きり。"
      description="どんな未来に心が動くか。これから生きてみたい人生を、自分の言葉で描く章です。"
    >
      <ul className={styles.lines} aria-label="未来を考える六つの分野">
        {areas.map(area => <li key={area}>{area}</li>)}
      </ul>
      <p className={styles.note}>旅と分野の関連付けは、今後の更新で使えるようになります。</p>
      <div className={styles.chapterActions}>
        <Link className={styles.primaryLink} href="/journey">Journey を開く</Link>
        <Link className={styles.textLink} href="/journey/my">これまでの旅を見る</Link>
      </div>
    </ChapterPage>
  );
}
