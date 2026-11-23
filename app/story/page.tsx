import type { Metadata } from 'next';
import Link from 'next/link';
import { ChapterPage } from '../book/ChapterPage';
import styles from '../book/book.module.css';

export const metadata: Metadata = { title: 'あなたのストーリー | LUNARIA' };

const chapters = ['はじまり', '育ち', '学びと出会い', '転機', 'いま'];

export default function StoryPage() {
  return (
    <ChapterPage
      title="あなたのストーリー"
      quote="あなたが生まれたことで、この世界にたった一つ、あなたという花が咲きました。"
      description="生まれてからいままで。心に残っている人や場所、人生の出来事を振り返る章です。"
    >
      <ol className={styles.lines} aria-label="人生の章">
        {chapters.map(chapter => <li key={chapter}>{chapter}</li>)}
      </ol>
      <p className={styles.note}>記憶を書き残せるようになるのは、今後の更新からです。</p>
      <div className={styles.chapterActions}>
        <Link className={styles.textLink} href="/history">日々の記録を見る</Link>
      </div>
    </ChapterPage>
  );
}
