'use client';

import { usePathname } from 'next/navigation';
import { BookDock } from '../book/BookDock';

export default function BottomNav() {
  const pathname = usePathname();

  if (pathname === '/' || ['/onboarding', '/result', '/intro'].some(
    route => pathname === route || pathname.startsWith(route + '/'),
  )) return null;

  return <BookDock pathname={pathname} />;
}
