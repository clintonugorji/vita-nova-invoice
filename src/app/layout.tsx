import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Vita Nova Group Invoice',
  description: 'Real Estate Invoice and Payment Management System',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-gray-50 text-gray-900 min-h-screen" suppressHydrationWarning>{children}</body>
    </html>
  )
}
