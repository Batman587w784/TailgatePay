// app/layout.tsx
// Root layout — the html/body shell for the entire app.
// Loads DM Sans, global styles, and applies the saved theme before React hydrates (no flash).

import type { Metadata, Viewport } from 'next'
import { DM_Sans } from 'next/font/google'
import './globals.css'
import { PostHogInit } from '@/components/PostHogInit'
import { FullStoryInit } from '@/components/FullStoryInit'
import { ErrorBoundary } from '@/components/ErrorBoundary'

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Tailgate — Money built for your team',
  description:
    'Named payment pools, budgets, donations, spirit shop, and discount cards — unified under one org identity.',
  manifest: '/manifest.json',
  icons: { icon: '/favicon.svg' },
}

export const viewport: Viewport = {
  themeColor: '#0D1F6E',
}

// Runs before first paint so the correct theme is applied with no flash of the wrong mode.
const themeScript = `
(function () {
  try {
    if (localStorage.getItem('theme') === 'dark') {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={dmSans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body><PostHogInit /><FullStoryInit /><ErrorBoundary>{children}</ErrorBoundary></body>
    </html>
  )
}
