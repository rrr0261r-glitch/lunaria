'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { StoryHeader } from '../book/StoryHeader';
import styles from '../book/book.module.css';

const passages = [
  '全員が、映画の主人公。',
  '人生は一度きり。今の人生をそのまま大切にすることも、一つの選択です。',
  '風の温度が変わり、葉の色が変わるように、あなたも少しずつ変わっている。',
  'あの日、どんな気持ちで世界を見ていたのか。その感覚を、未来のあなたへ届ける小さな手紙です。',
  'こんな人生を生きてみたい。その願いがあるなら、自分で次の一歩を選べます。',
  '私に生まれてよかった。この人生で過ごせてよかった。',
];

export default function IntroPage() {
  const [index, setIndex] = useState(0);
  const router = useRouter();
  const isLast = index === passages.length - 1;

  return (
    <div className={styles.surface}>
      <StoryHeader />
      <main className={styles.chapter}>
        <Link className={styles.textLink} href="/">本に戻る</Link>
        <h1>プロローグ</h1>
        <div aria-live="polite" aria-atomic="true">
          <blockquote className={styles.prologueText}>{passages[index]}</blockquote>
          {isLast && <p className={styles.note}>LUNARIA が大切にする願い。</p>}
          <p className={styles.step}>{index + 1} / {passages.length}</p>
        </div>
        <div className={styles.chapterActions}>
          <button
            className={`${styles.primaryLink} ${styles.nextButton}`}
            type="button"
            onClick={() => isLast ? router.push('/') : setIndex(index + 1)}
          >
            {isLast ? '読み終える' : '次へ'}
          </button>
        </div>
      </main>
    </div>
  );
}
