import Image from 'next/image';
import Link from 'next/link';
import desk from '@/public/lunaria-desk.png';
import wordmark from '@/public/lunaria-wordmark.png';
import { BookDock } from './book/BookDock';
import { ChapterIcon } from './book/ChapterIcon';
import { Blossoms, FilmStrip, LongArrow, Quill, Sprig } from './book/HomeOrnaments';
import { StoryMotion } from './book/StoryMotion';
import styles from './book/reference-home.module.css';

const chapters = [
  { href: '/calendar', title: 'Calendar', description: '日々の記録と、ふりかえり', icon: 'calendar' },
  { href: '/journal', title: 'Journal', description: 'いまの気持ちを、自由に書く', icon: 'journal' },
  { href: '/future', title: 'My Journey', description: 'これからの私を描く', icon: 'journey' },
  { href: '/story', title: 'My Story', description: 'これまでの人生を、物語として', icon: 'story' },
] as const;

export default function HomePage() {
  return (
    <main className={styles.home}>
      <div className={styles.scene}>
        <Image className={styles.artwork} src={desk} alt="" fill sizes="(max-width: 610px) 100vw, 610px" preload />

        <div className={styles.introduction}>
          <header className={styles.brand}>
            <h1><Image src={wordmark} alt="LUNARIA" sizes="(max-width: 610px) 60vw, 370px" preload /></h1>
            <p>わたしの人生という、ひとつの映画</p>
            <span className={styles.divider} aria-hidden="true" />
          </header>

          <p className={styles.prologue}>
            <span>今日も、またひとつ。</span><br />
            <span>わたしの物語が、</span><br />
            <span>静かに続いていく。</span>
          </p>
        </div>

        <div className={styles.bookHeading}>
          <h2>今日、どこから旅をはじめますか？</h2>
          <p>— わたしの物語のつづきへ —</p>
          <Quill className={styles.quill} />
        </div>

        <div className={styles.leftPage} aria-hidden="true">
          <span className={styles.signature}>This is<br />My Story</span>
          <FilmStrip className={styles.film} />
        </div>
        <Blossoms className={styles.blossoms} />

        <nav className={styles.chapters} aria-label="本の章">
          {chapters.map(chapter => (
            <Link key={chapter.href} href={chapter.href} className={styles.chapterLink}>
              <ChapterIcon name={chapter.icon} className={styles.chapterIcon} />
              <span>
                <span className={styles.chapterTitle}>{chapter.title}</span>
                <span className={styles.chapterDescription}>{chapter.description}</span>
              </span>
              <LongArrow className={styles.arrow} />
            </Link>
          ))}
        </nav>

        <Link className={styles.theme} href="/topics#weekly-theme">
          <span className={styles.themeImage} aria-hidden="true">
            <Image src={desk} alt="" fill sizes="165px" />
          </span>
          <span>
            <span className={styles.themeLabel}>今週のテーマ</span>
            <span className={styles.themeTitle}>変化を感じてみる</span>
          </span>
          <Sprig className={styles.sprig} />
          <span className={styles.themeChevron} aria-hidden="true" />
        </Link>

        <div className={styles.dock}><BookDock pathname="/" embedded /></div>
      </div>

      <details className={styles.textView}>
        <summary>文字で表示・プロローグ</summary>
        <nav aria-label="文字で選ぶ">
          <ul>
            {chapters.map(chapter => (
              <li key={chapter.href}><Link href={chapter.href}>{chapter.title} — {chapter.description}</Link></li>
            ))}
            <li><Link href="/history">日々の記録を見る</Link></li>
            <li><Link href="/intro">プロローグを読む</Link></li>
          </ul>
        </nav>
        <StoryMotion />
      </details>
    </main>
  );
}
