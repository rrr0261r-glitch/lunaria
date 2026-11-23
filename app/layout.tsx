import type { Metadata } from 'next'
import './globals.css'
import BottomNav from './components/BottomNav'
import AccountSync from './components/AccountSync'
import { fontVariables } from './fonts'

export const metadata: Metadata = {
  title: 'Lunaria',
  description: 'これまでの記憶を振り返り、これからの物語を自分の言葉で描く。',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ja" className={fontVariables}>
      <body>
        {children}
        <BottomNav />
        <AccountSync />
      </body>
    </html>
  )
}
