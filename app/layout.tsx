import type { Metadata } from 'next'
import './globals.css'
import BottomNav from './components/BottomNav'
import AccountSync from './components/AccountSync'

export const metadata: Metadata = {
  title: 'Lunaria',
  description: '星と自分を整えるライフログ',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ja">
      <body>
        {children}
        <BottomNav />
        <AccountSync />
      </body>
    </html>
  )
}