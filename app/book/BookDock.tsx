import Link from 'next/link';
import { FEATURES } from '@/lib/features';
import { DockIcon, type DockIconName } from './DockIcon';
import styles from './book-dock.module.css';

const primary: { href: string; label: string; icon: DockIconName; routes: string[] }[] = [
  { href: '/', label: 'ホーム', icon: 'home', routes: ['/journal', '/story'] },
  { href: '/journey', label: '旅路', icon: 'journey', routes: ['/future'] },
  { href: '/actions', label: '行動', icon: 'actions', routes: [] },
  { href: '/topics', label: 'トピック', icon: 'topics', routes: ['/explore'] },
  { href: '/account', label: 'マイページ', icon: 'account', routes: ['/login', '/auth'] },
];

const secondary = [
  { href: '/calendar', label: 'カレンダー' },
  { href: '/history', label: '記録' },
  ...(FEATURES.fortune ? [{ href: '/fortune', label: '星読み' }] : []),
];

function within(pathname: string, route: string) {
  return pathname === route || (route !== '/' && pathname.startsWith(route + '/'));
}

export function BookDock({ pathname, embedded = false }: { pathname: string; embedded?: boolean }) {
  return (
    <nav className={`${styles.dock} ${embedded ? styles.embedded : styles.fixed}`} aria-label="メインナビゲーション">
      <div className={styles.primary}>
        {primary.map(({ href, label, icon, routes }) => {
          const active = [href, ...routes].some(route => within(pathname, route));
          const center = icon === 'actions';
          return (
            <Link
              key={href}
              href={href}
              className={`${styles.link} ${center ? styles.center : ''}`}
              aria-current={pathname === href ? 'page' : active ? 'location' : undefined}
            >
              <DockIcon name={icon} className={styles.icon} fillClassName={styles.fill} />
              <span className={center ? styles.hiddenLabel : undefined}>{label}</span>
            </Link>
          );
        })}
      </div>
      {!embedded && (
        <div className={styles.secondary}>
          {secondary.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={pathname === href ? 'page' : within(pathname, href) ? 'location' : undefined}>{label}</Link>
          ))}
        </div>
      )}
    </nav>
  );
}
