// Single source of truth for all user-facing branding.
// Change the values here and every screen, email, PDF and template follows.
// Note: BRAND.name intentionally wins over NEXT_PUBLIC_COMPANY_NAME —
// env values baked into old Vercel builds would otherwise keep the old brand.
export const BRAND = {
  name: 'Reycord',
  tagline: 'Track Clients. Record Payments.',
  description: 'Client management, invoicing and payment platform.',
  emailName: 'Reycord',
  copyright: '© 2026 Reycord. All rights reserved.',
  logoPath: '/logo.png',
  supportEmail: 'support@reycord.com',
} as const
