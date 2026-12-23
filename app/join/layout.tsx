import type { Metadata } from 'next'
import { authFont } from '../fonts'

export const metadata: Metadata = { title: 'Join your team | Jobuls', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className={authFont.variable}>{children}</div>
}
