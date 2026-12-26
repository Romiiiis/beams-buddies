import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { ButtonLoading } from '@/components/ButtonLoading'

// One typeface for the whole CRM. Pages reference it through the --font-sans variable.
const inter = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })

// Lock the initial zoom to the phone's width. Pages render a desktop layout for a moment
// before switching to mobile, and without a max scale iOS zooms out to fit that first
// frame and stays zoomed out on the first visit.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#FAFAFA',
}

export const metadata: Metadata = {
  title: 'Jobuls',
  description: 'Job and customer management for trades',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Jobuls',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} style={{ background: '#FAFAFA' }}>
      <head>
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=5" />
        {process.env.NEXT_PUBLIC_SUPABASE_URL && <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />}
        {process.env.NEXT_PUBLIC_SUPABASE_URL && <link rel="dns-prefetch" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />}
      </head>
      <body suppressHydrationWarning style={{ margin: 0, padding: 0, background: '#FAFAFA' }}>
        {children}
        <ButtonLoading />
      </body>
    </html>
  )
}