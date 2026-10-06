import type { Metadata } from 'next'
import './globals.css'
import { BRAND } from '@/config/branding'
import { PostHogProvider } from '@/components/analytics/PostHogProvider'

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.description,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-gray-50 text-gray-900 min-h-screen" suppressHydrationWarning>
        <PostHogProvider>{children}</PostHogProvider>
      </body>
    </html>
  )
}
