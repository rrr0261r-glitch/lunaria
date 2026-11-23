import Link from 'next/link';
import type { ReactNode } from 'react';
import { StoryHeader } from './StoryHeader';
import styles from './book.module.css';

interface ChapterPageProps {
  title: string;
  quote: ReactNode;
  description: string;
  children: ReactNode;
}

export function ChapterPage({ title, quote, description, children }: ChapterPageProps) {
  return (
    <div className={styles.surface}>
      <StoryHeader />
      <main className={styles.chapter}>
        <Link className={styles.textLink} href="/">本に戻る</Link>
        <h1>{title}</h1>
        <blockquote>{quote}</blockquote>
        <p>{description}</p>
        {children}
      </main>
    </div>
  );
}
