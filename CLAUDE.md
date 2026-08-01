@AGENTS.md

# Reycord — Project Guide for AI Assistants

Reycord (product name; repo/package still `vita-nova-invoice`) is a
production client-management, invoicing, and payment platform for a Nigerian
real-estate/land-sales business. Clients buy plots/units (properties); sales
are recorded; payments are collected (often as installments); invoices and
receipts are generated as PDFs and delivered by email/WhatsApp.

> **Read `AGENTS.md` first (imported above).** This is a modified build of
> Next.js **16.2.7** with breaking changes from what you may know. Before
> writing framework code, read the relevant guide under
> `node_modules/next/dist/docs/`. If `node_modules` is absent (fresh clone),
> run `npm install` first so those docs and the build exist.

## The biggest gotcha: middleware is `src/proxy.ts`

This fork renames Next.js middleware. **There is no `middleware.ts`.** The
edge middleware lives in `src/proxy.ts`, exports a function named `proxy`
(not `middleware`), and still uses `export const config = { matcher: [...] }`.
It handles Supabase auth: unauthenticated users are redirected to `/login`,
except for `/api`, `/view` (public invoice/receipt links), and
`/reset-password`. If you need to change route protection, edit `proxy.ts`.

Assume other conventions may differ too — verify against
`node_modules/next/dist/docs/` rather than trusting training-data instincts.

## Commands

```bash
npm run dev        # next dev -H 0.0.0.0 (port 3000)
npm run build      # next build
npm start          # next start
npm run typecheck  # tsc --noEmit  — run this after any TS change
npm test           # vitest run (unit tests)
npm run test:watch # vitest watch
```

CI (`.github/workflows/ci.yml`) runs, in order: `typecheck` → `test` →
`build`. Keep all three green. Build needs `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` present. Node 20.

Tests are Vitest, `node` environment, matched by `src/**/*.test.ts` (see
`vitest.config.ts`). The `@/*` alias resolves to `src/*` in both tsconfig and
Vitest. Financial math is the primary tested surface (`src/lib/utils.test.ts`).

## Architecture

Next.js App Router under `src/app/`, organized with route groups:

- `src/app/(auth)/` — `login`, its own minimal layout (Aurora background).
- `src/app/(dashboard)/` — the authenticated app. `layout.tsx` is a **client
  component** that loads the user's `profile`, renders `Sidebar` + `Topbar`,
  and auto-creates a `staff` profile for first-time users. Pages: dashboard
  (`page.tsx`), `clients`, `properties`, `sales`, `invoices`, `payments`,
  `receipts`, `receivables`, `reconciliation` (admin), `email-history`,
  `whatsapp`, `settings`, `users` (admin). Detail routes use `[id]`.
- `src/app/view/[token]/` and `src/app/view/receipt/[token]/` — **public**,
  token-gated invoice/receipt views (no auth; allow-listed in `proxy.ts`).
- `src/app/api/` — Route Handlers: `invoices/[id]/email`, `receipts/[id]/email`,
  `email/test`, `reminders/process` (cron), `users` + `users/[id]` (admin CRUD),
  `whatsapp/send`, `whatsapp/webhook`, `debug/sentry`.

Supporting directories:

- `src/components/` — `ui/` (design-system primitives: Button, Input, Modal,
  Card, Badge, Select, …), plus feature folders (`clients/`, `invoices/`,
  `payments/`, `properties/`, `sales/`, `dashboard/`, `layout/`, `pdf/`,
  `analytics/`).
- `src/lib/` — `supabase/` clients, `utils.ts` (money/date/formatting),
  `mailer.ts`, `whatsapp.ts`, `storage.ts`, `csv.ts`, `rate-limit.ts`,
  `logger.ts`.
- `src/config/branding.ts` — single source of truth for all user-facing brand
  strings.
- `src/types/database.ts` — hand-maintained TS types for every table/row and
  the joined/computed fields the UI expects.
- `supabase/migrations/` — ordered SQL migrations (the real schema).

## Supabase clients — pick the right one

- **Browser** (`@/lib/supabase/browser`, `createClient()`): client components.
  Subject to Row-Level Security (RLS).
- **Server SSR** (`@/lib/supabase/server`, `createClient()`): Route Handlers /
  server code acting *as the logged-in user*. Reads cookies via `next/headers`.
  Subject to RLS.
- **Admin** (`@/lib/supabase/server`, `createAdminClient()`): uses the
  **service-role key**, bypasses RLS. Use only server-side for privileged work
  (auth admin APIs, cron with no user session). Never import this into client
  code. See `api/users/route.ts` (verify caller is `admin` *then* use admin
  client) and `api/reminders/process/route.ts` (cron) for the pattern.

RLS is locked down (`004_rls_lockdown.sql`, `021_revoke_anon_admin_rpcs.sql`).
Role is read from `profiles.role` (`admin` | `staff`); privileged DB logic uses
`get_my_role()`. Admin-only API routes must re-check the caller's role server-side
— don't trust the client.

## Data model & financial invariants (critical)

Tables: `profiles`, `clients`, `properties`, `sales`, `payments`, `invoices`,
`invoice_items`, `receipts`, `email_history`, `payment_schedules`,
`installment_reminders`, `bank_statement_lines`, `whatsapp_messages`,
`audit_log`. Types live in `src/types/database.ts`.

Core workflow: `Client → Property → Sale → Payment(s) → Invoice/Receipt (PDF)
→ email/WhatsApp`. Selling a property flips its status (`available → reserved
→ sold`); properties can be multi-unit (`total_units`).

**Money rules — do not deviate:**

- Currency is **NGN**. Use `formatCurrency` for the UI (renders ₦ via
  `Intl`); use `formatCurrencyPDF` (`"NGN "` prefix) in PDFs — jsPDF's built-in
  fonts can't render ₦.
- `calculateInvoiceTotals` in `src/lib/utils.ts` is the **single JS source of
  truth** for invoice totals and **must stay bit-for-bit consistent** with the
  SQL (`invoice_with_totals` view and `mark_invoice_paid`). It computes in
  **integer kobo** (1 naira = 100 kobo) to avoid float drift:
  `discounted = max(subtotal − discount, 0)`, `total = discounted × (1 + vat/100)`.
  If you change the formula, change it in **both** places and update the test.
- Invoice numbers (`INV-YYYY-NNNN`) and receipt numbers (`RCP-YYYY-NNNN`) are
  generated by **DB triggers** — never assign them in app code.

**Integrity enforced in the database, not just the app** (see migrations):
no overpayment, invoice/receipt immutability + soft-delete, accounting
**period close/lock**, property capacity, receipt snapshots, reversal/refund
ledger, bank reconciliation, audit logging. Prefer the provided RPCs over
raw writes for these flows: `mark_invoice_paid`, `update_invoice_atomic`,
`record_reversal`, `allocate_payment_to_schedule`, `close_period` /
`reopen_period`, `match_bank_line` / `ignore_bank_line`, `dashboard_stats`,
`dashboard_monthly`, `aged_receivables`.

### Migrations

`supabase/migrations/001_…` through `026_…`, applied **in numeric order** in
the Supabase SQL editor (or CLI). Migrations are the authoritative schema.
When adding schema, add a new numbered migration **and** update
`src/types/database.ts` to match. `DR-PLAN.md` documents FK import order for
rebuilds; `RUNBOOK.md` covers ops.

## Conventions

- **TypeScript strict**, path alias `@/* → src/*`. Run `npm run typecheck`.
- **Forms**: `react-hook-form` + `zod` via `@hookform/resolvers/zod`. Define a
  `z.object` schema, `type FormData = z.infer<typeof schema>`, wire with
  `zodResolver`. See `src/components/*/*Form.tsx`.
- **Styling**: Tailwind CSS **v4** (PostCSS, `@import "tailwindcss"`). Custom
  design tokens are declared in `src/app/globals.css` via `@theme`
  (`--color-ink`, `--color-ink-hover`, `--color-surface`) and used as utilities
  (`bg-ink`, `bg-surface`, `text-ink`). Merge classes with `cn()` from
  `@/lib/utils` (clsx + tailwind-merge). Respect `prefers-reduced-motion` and
  the `.no-print` print rules already in `globals.css`.
- **Icons**: `lucide-react`. **Charts**: `recharts`. **PDFs**: `jspdf` +
  `jspdf-autotable` (generators in `src/components/pdf/`, shared brand in
  `pdfBrand.ts`). **Spreadsheets/CSV**: `xlsx` + `src/lib/csv.ts`.
- **Branding**: never hardcode the company/product name — import `BRAND` from
  `@/config/branding`. Note `BRAND.name` intentionally **overrides**
  `NEXT_PUBLIC_COMPANY_NAME` (stale env values in old Vercel builds would
  otherwise resurface the old brand). `scripts/generate-user-guide.js` runs
  outside the TS build and duplicates the brand name — keep it in sync.
- **Errors/logging**: use `logError`/`logInfo` from `@/lib/logger` (console
  today; Sentry-ready). Sentry is wired via `src/instrumentation.ts` (server)
  and `src/instrumentation-client.ts` (browser) but is a **no-op unless a DSN
  is set**. Analytics is PostHog (`src/components/analytics/PostHogProvider`).
- **Rate limiting**: `rateLimit()` from `@/lib/rate-limit` guards send-type API
  routes. It's in-memory/per-instance — an upper bound, not a hard cap.
- **Storage**: passport photos live in a **private** `passports` bucket; render
  them through `getPassportUrl()` (signed URLs, 1h) — never assume public URLs.

## Integrations

- **Email** (`src/lib/mailer.ts`): dual transport, auto-selected. **Brevo HTTP
  API** is preferred (`BREVO_API_KEY` + `EMAIL_FROM_ADDRESS`) — no SMTP/IP
  issues on Vercel. **SMTP** (nodemailer) is the fallback (`SMTP_USER`/`SMTP_PASS`,
  also honors `GMAIL_USER`/`GMAIL_APP_PASSWORD`). Use `isEmailConfigured()`,
  `verifyEmail()`, `sendEmail()`. Errors are translated to actionable messages.
  (README/RUNBOOK mention Resend/Gmail historically; the code is Brevo-first.)
- **WhatsApp** (`src/lib/whatsapp.ts`): Meta WhatsApp Business Cloud API
  (Graph `v18.0`). Template messages via `WA_TEMPLATES` + `sendWhatsAppTemplate`;
  `normalizePhone` handles Nigerian `0…` → `234…`. Configure
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`; webhook verification uses
  `WHATSAPP_APP_SECRET` + `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
- **Cron**: `vercel.json` schedules a daily `GET /api/reminders/process`
  (09:00 UTC) for installment reminders. The route authorizes via
  `Authorization: Bearer <CRON_SECRET>` and runs as the admin/service-role
  client (no user session).

## Environment variables

Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`.

Common/optional: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_COMPANY_*` (ADDRESS,
PHONE, EMAIL, WEBSITE) and `NEXT_PUBLIC_BANK_*` (for PDFs), email
(`BREVO_API_KEY` + `EMAIL_FROM_ADDRESS`, or `SMTP_*` / `GMAIL_*`,
`EMAIL_FROM_NAME`), WhatsApp (`WHATSAPP_*`), `CRON_SECRET`, and Sentry
(`SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN`). Full ops list in `RUNBOOK.md`;
env reference table in `README.md`.

Security headers (frame/XSS/referrer/permissions) are set globally in
`next.config.ts`.

## Where to look

| Need | File |
|---|---|
| Auth / route protection | `src/proxy.ts` |
| Money math (JS source of truth) | `src/lib/utils.ts` (+ SQL views/RPCs) |
| DB schema (authoritative) | `supabase/migrations/*.sql` |
| Row/entity TS types | `src/types/database.ts` |
| Nav & role gating | `src/components/layout/Sidebar.tsx` |
| Branding strings | `src/config/branding.ts` |
| Email / WhatsApp | `src/lib/mailer.ts`, `src/lib/whatsapp.ts` |
| Ops & disaster recovery | `RUNBOOK.md`, `DR-PLAN.md` |

## Working agreements

- Make changes on the designated feature branch; commit with clear messages;
  don't open a PR unless asked.
- After edits: `npm run typecheck` and `npm test`. Add/adjust Vitest tests for
  any change to financial logic.
- Touching invoice/payment totals means editing **both** the JS
  (`calculateInvoiceTotals`) **and** the SQL, then the test — they must agree.
- Adding schema means a new numbered migration **plus** matching
  `src/types/database.ts` updates.
- Framework/API questions: consult `node_modules/next/dist/docs/` — this
  Next.js differs from stock.
