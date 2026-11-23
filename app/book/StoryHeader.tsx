import Link from 'next/link';
import styles from './book.module.css';

export function StoryHeader() {
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.wordmark} aria-label="LUNARIA の本">LUNARIA</Link>
      <Link href="/account" className={styles.accountLink}>アカウント</Link>
    </header>
  );
}
