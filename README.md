# Reycord — Track Clients. Record Payments.

A production-ready client management, invoicing and payment platform built with Next.js, Supabase, and TypeScript. All user-facing branding is centralized in `src/config/branding.ts`.

## Features

- **Client Management** — Create and manage client profiles with passport photo uploads
- **Property Listings** — Track available, reserved, and sold plots with pricing
- **Sales Recording** — Link clients to properties, auto-update property status
- **Invoicing** — Dynamic line items, VAT, discounts, PDF generation, email sending
- **Payments** — Record payments per sale, track progress with visual bar
- **Receipts** — Auto-generated on payment, downloadable PDF
- **Dashboard** — Revenue charts, outstanding balances, overdue alerts
- **AI Weekly Briefing** — Plain-English summary of the week (wins, risks, actions) for admins, generated on demand or every Monday; all figures computed in SQL, the AI only explains them
- **Role-Based Access** — Admin and Staff roles with guarded routes
- **Email** — Resend integration (stubbed — activate with `RESEND_API_KEY`)

## Tech Stack

| Layer | Tech |
|---|---|
| Framework | Next.js 15 (App Router) |
| Database + Auth | Supabase |
| Styling | Tailwind CSS |
| PDF | jsPDF + jspdf-autotable |
| Charts | Recharts |
| Forms | react-hook-form + zod |
| Email | Resend (optional) |

## Quick Start

### 1. Clone and install

```bash
git clone <your-repo-url>
cd vita-nova-invoice
npm install
```

### 2. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com)
2. Run the migration file in the SQL editor:
   ```
   supabase/migrations/001_initial.sql
   ```
3. Enable Email Auth in Authentication → Providers

### 3. Configure environment variables

```bash
cp .env.local.example .env.local
```

Fill in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Company contact details (brand name/tagline come from src/config/branding.ts)
NEXT_PUBLIC_COMPANY_ADDRESS=Lagos, Nigeria
NEXT_PUBLIC_COMPANY_PHONE=+234 000 000 0000
NEXT_PUBLIC_COMPANY_EMAIL=info@example.com
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app

# Optional — enables email sending (Brevo HTTP API preferred, SMTP fallback)
BREVO_API_KEY=xkeysib-...
EMAIL_FROM_ADDRESS=invoices@example.com
```

### 4. Create Storage bucket

In Supabase Dashboard → Storage → New bucket:
- Name: `passports`
- Public: `false`

### 5. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 6. Create first admin user

1. Sign up via the login page
2. In Supabase SQL Editor run:
   ```sql
   UPDATE profiles SET role = 'admin' WHERE id = 'your-user-id';
   ```

## Deploy to Vercel

```bash
npm i -g vercel
vercel
```

Set all environment variables in Vercel Dashboard → Project → Settings → Environment Variables.

## Database Schema

Tables: `profiles`, `clients`, `properties`, `sales`, `payments`, `invoices`, `invoice_items`, `receipts`, `email_history`

Invoice numbers auto-generated as `INV-YYYY-NNNN` via PostgreSQL trigger.
Receipt numbers auto-generated as `RCP-YYYY-NNNN` via PostgreSQL trigger.

## Workflow

```
Add Client → Add Property → Create Sale → Record Payments → Generate Invoice → Download PDF
```

## Environment Variables Reference

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service role key (server-side only) |
| `NEXT_PUBLIC_COMPANY_NAME` | No | Company name on PDFs/emails |
| `NEXT_PUBLIC_COMPANY_ADDRESS` | No | Company address on PDFs |
| `NEXT_PUBLIC_COMPANY_PHONE` | No | Company phone on PDFs |
| `NEXT_PUBLIC_COMPANY_EMAIL` | No | Company email on PDFs |
| `NEXT_PUBLIC_APP_URL` | No | App URL for email links |
| `RESEND_API_KEY` | No | Activates email sending |
| `RESEND_FROM_EMAIL` | No | Sender address for emails |
| `ANTHROPIC_API_KEY` | No | Activates the AI Weekly Briefing (server-side only) |
| `ANTHROPIC_MODEL` | No | Override the briefing model (default `claude-sonnet-5-5`) |
| `BRIEFING_TIMEZONE` | No | Timezone for briefing weeks (default `Africa/Lagos`) |
| `CRON_SECRET` | For crons | Protects the reminder and weekly briefing cron endpoints |

## AI Weekly Briefing

1. Run `supabase/migrations/027_ai_briefings.sql` in the Supabase SQL editor.
2. Set `ANTHROPIC_API_KEY` (and `CRON_SECRET` if not already set) in Vercel.
3. Admins open **Weekly Briefing** in the sidebar and click **Generate now**. A briefing for the Mon–Sun week is also created automatically every Monday at 07:00 Lagos time (`vercel.json`).

How it works: `briefing_metrics(p_end)` computes every figure in SQL (collections vs last week, new sales, outstanding, overdue by age, top overdue clients, installments due in the next 7 days, per-estate collection rates). `src/lib/briefing.ts` formats them and pre-computes comparisons, then Claude writes the briefing through a forced structured tool call. Claude never sees raw data rows and never does arithmetic. Each briefing stores the exact metrics snapshot it was written from, and briefings are admin-only and immutable (RLS).
