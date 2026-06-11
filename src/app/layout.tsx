import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'VNGFinance — Vita Nova Group',
  description: 'Real estate invoice, payment and receivables management by Vita Nova Group',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-gray-50 text-gray-900 min-h-screen" suppressHydrationWarning>{children}</body>
    </html>
  )
}
