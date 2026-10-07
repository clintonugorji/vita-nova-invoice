# Reycord — Deferred Work Register

Running list of known work that is **deliberately not done yet**. Every item was
found by inspection and is recorded with its evidence so it can be picked up cold.

Nothing here has been approved for execution. Items move out only when explicitly
approved. Append to this file as new findings land.

Last updated: 2026-10-06 · branch `saas-conversion` @ `994180d`

Status key: `OPEN` · `BLOCKED` (waiting on someone/something) · `APPROVED` (cleared to do) · `DONE`

---

## A. Blocks the SaaS conversion — resolve before any tenancy work

### A1 — Production frontend does not serve `BLOCKED`
The original reported symptom, still unresolved. Supabase is healthy and the daily
Vercel cron (`/api/reminders/process`, 09:00) runs fine and returns 200, so the
serverless side deploys. But gateway logs showed **no browser traffic at all** in
24h — no auth calls, no page-driven REST. The app fails before it reaches Supabase.
Leading causes: Deployment Protection (login wall), or missing
`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel Production
(the cron would still work, since it runs server-side with the service-role key).
**Blocked on:** Vercel connection re-authorized for the `reycord` project + team
(every project-level read returns 403/404 today), and/or the environment network
policy allowing `reycord.vercel.app`.

### A2 — No database backup of any kind `BLOCKED`
Org `Clinton's Org` is on plan `free`: no automated backups, no PITR, no branching.
`DR-PLAN.md` Layer 1 assumes a Pro upgrade that never happened; Layer 2 (monthly
CSV) has no evidence of ever running. Only safety net today is the read-only JSON
export of all 65 rows + schema snapshot taken 2026-10-06.
**Next:** local `pg_dump` (needs client **≥ 17** — server is 17.6; distro default
is often 16 and will refuse), then Pro upgrade for PITR.

### A3 — Choose the SaaS database environment `OPEN`
Recommendation already given: **fresh Supabase project** (or a Pro *branch*), not
`reycord-staging`. Rationale: a clean baseline is the only way to prove `027` by
replaying `001-027` and diffing catalogs against production. Replaying onto
staging's unknown older schema would hit `IF NOT EXISTS` guards and silently skip
objects. Awaiting decision.

### A4 — `027` ↔ production equivalence not machine-verified `OPEN`
`006 ≡ 027` is machine-checked (normalized bodies identical). `027 ≡ production`
rests on transcription from `pg_get_functiondef`. The definitive proof is replaying
into a scratch database and diffing catalogs — which needs A3. Until then the
migration chain is "sound as far as verified", not proven-by-restore.

### A5 — Three production concerns the migrations do not capture `OPEN`
Never in the repo, so no rebuild reproduces them:
- **3 active `pg_cron` jobs** — rows in `cron.job`, not DDL:
  `mark_overdue_invoices` (hourly), `mark_overdue_installments` (01:00),
  `queue_installment_reminders` (08:00)
- **`auth.users`** — 2 accounts, both `role='admin'`
- **Storage bucket config** — the `passports` bucket (its 4 RLS policies *are* in `005`)

Also: any restored copy or clone **inherits those cron jobs** and will start mutating
invoice/installment state on schedule. Disable cron in any non-production copy first.

---

## B. Security and correctness — independent of the SaaS work

### B1 — `authenticated` can execute 8 admin RPCs `OPEN`
Highest-value security fix available. `PUBLIC` and `anon` are correctly revoked, but
`authenticated` retains `EXECUTE` on `close_period`, `reopen_period`,
`generate_payment_schedule`, `allocate_payment_to_schedule`, `match_bank_line`,
`unmatch_bank_line`, `ignore_bank_line`, `get_my_role`. In an accounting system, a
regular signed-in user being able to **reopen a closed period** is a control failure,
not a nit. Fix: revoke from `authenticated`, gate behind `get_my_role() = 'admin'`.
Deliberately NOT included in `027` — `027`'s job was to reproduce production as-is.

### B2 — `calculateInvoiceTotals` vs SQL: kobo mismatch, untested `OPEN`
The stranded `CLAUDE.md` (see D1) states `calculateInvoiceTotals` in
`src/lib/utils.ts` is the single JS source of truth for invoice totals and **must
stay bit-for-bit consistent** with `invoice_with_totals` and `mark_invoice_paid`,
computing in **integer kobo** (NGN, 1 naira = 100 kobo) to avoid float drift.
Production's `mark_invoice_paid` computes
`GREATEST(subtotal − discount, 0) × (1 + vat/100.0)` in `NUMERIC` — not integer kobo.
Whether these agree at **every** input is untested. This is money logic, and a
tenancy rewrite could silently bury it. Settle it BEFORE the rewrite, not after.
Read-only to test.

### B3 — Leaked password protection disabled `OPEN`
Supabase Auth advisory. One dashboard toggle, free, checks against HaveIBeenPwned.

### B4 — PostgREST timeout on the reminders query `OPEN`
One `Warp server error: Thread killed by timeout manager` immediately after the
09:12 cron hit. That query nests four levels of embeds
(`client`, `schedule`, `sale→property`). Harmless at 65 rows; a real timeout source
at scale. Watch or flatten.

### B5 — Public invoice/receipt tokens never expire `OPEN`
From `RUNBOOK.md` known limitations. `/view/[token]` and `/view/receipt/[token]` are
unauthenticated and permanent — no revocation. Worth revisiting for multi-tenant,
where a leaked token crosses a tenant boundary.

---

## C. After the SaaS checkpoint — Sentry (approved to defer, 2026-10-06)

Sentry **is** wired in code (`@sentry/nextjs` ^10.57.0, added in `15d52f8`):
`src/instrumentation.ts` (server init + `onRequestError`),
`src/instrumentation-client.ts` (browser init + `onRouterTransitionStart`),
`src/app/global-error.tsx` (`captureException`), `/api/debug/sentry` (admin-only
throw), and a Settings self-check button. Both inits are DSN-gated and no-op
without one. Three gaps:

### C1 — `next.config.ts` is not wrapped with `withSentryConfig` `OPEN`
Plain config, security headers only. No source-map upload, so stack traces point at
minified bundles instead of TypeScript. Runtime capture still works via the
instrumentation hooks — this is about traces being *readable*. Biggest of the three.

### C2 — `logError` never reaches Sentry `OPEN`
`src/lib/logger.ts` is console-only, with the Sentry call commented out:
`// if (process.env.SENTRY_DSN) { Sentry.captureException(error, { extra: context }) }`.
So every error through the app's *centralized* logger is invisible to Sentry; only
unhandled route errors and root React crashes are captured. Significant blind spot.

### C3 — Runtime DSN state unverified `BLOCKED`
Is `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` actually set in Vercel Production?
Couldn't read it (same blocker as A1). Fastest check: the deployed Settings page
reports it directly — but that needs A1 resolved first.

**Prerequisite for C1/C2:** `AGENTS.md` requires reading
`node_modules/next/dist/docs/` before writing code, because this Next version
(16.2.7) has breaking changes vs training data. `node_modules` is **not installed**
in this clone — `npm install` first. Instrumentation hooks and `withSentryConfig`
are exactly the conventions that moved.

---

## D. Housekeeping

### D1 — A 226-line `CLAUDE.md` is stranded on an unmerged branch `OPEN`
`claude/claude-md-docs-d3kotl` @ `408abfc` — its only change. On `master`,
`CLAUDE.md` is one line (`@AGENTS.md`). The branch version documents the
`src/proxy.ts` middleware gotcha, Supabase client selection, financial invariants
(source of B2), migration conventions, and working agreements. It references
`AGENTS.md`, so it does not conflict. Cannot conflict with our work (one file,
untouched by master). Suggest revisiting **after** the tenancy schema settles — much
of its data-model content would need rewriting for multi-tenancy, so merging now
means writing it twice.

### D2 — `RUNBOOK.md:107` is stale on Sentry `OPEN`
Still says "No Sentry/Logflare error tracking yet (`logError` writes to console
only)". Written before `15d52f8` added Sentry; `RUNBOOK.md` untouched since.
Half-accurate by accident — the `logError` clause is still true (C2), "no Sentry"
is not. Fix alongside C1/C2.

### D3 — `invoices.public_token` TEXT vs `receipts.public_token` UUID `OPEN`
Same concept, two types. `027` reproduces this **deliberately** (its job was to
match production, not improve it). `src/types/database.ts:88` already declares
`public_token: string | null`, corroborating TEXT. Unify only as a considered change.

### D4 — `027` §5 duplicates `006`'s `update_invoice_atomic` `OPEN`
Intentional belt-and-braces so `027` alone can bring any `001-026` database to
production state. But it is two sources of truth for one function. If you later
prefer one, delete `027` §5 — not `006`.

### D5 — RLS role targeting is inconsistent `OPEN`
5 tables scope policies to `{authenticated}` (accounting_periods, audit_log,
bank_statement_lines, installment_reminders, payment_schedules); 10 to `{public}`.
No single mechanical transform exists for tenancy as a result. Will be rewritten
wholesale during the conversion — recorded so it is not mistaken for a bug then.

### D6 — 30 RLS policies re-evaluate `auth.<fn>()` per row `OPEN`
Supabase performance advisory 0003. Harmless at 65 rows; bites at scale. Fix is
`(select auth.uid())`. Low priority precisely because the tenancy rewrite touches
every one of these policies anyway — fold it into that work.

### D7 — 14 "unused index" advisories — **ignore** `OPEN`
With near-zero traffic the planner has no usage stats. Not a real signal yet.
Recorded so it is not re-raised as a finding.

### D8 — `brag-output` branch: archive, do not delete `OPEN`
`claude/blissful-meitner-szhd0f` @ `99a8e51` — 45 files, all under `brag-output/`,
zero files under `src/` or `supabase/`. A marketing launch video (~12 MB of rendered
MP4 plus licensed music/SFX) that exists nowhere else. Irrelevant to this project;
do not prune the branch.

### D9 — `reycord-staging` is paused with unknown contents `OPEN`
`trtqprtoksaxxjwqsqjo`, eu-west-2, PG 17.6.1.141, `INACTIVE` (free-tier idle pause).
Unreachable without reactivating, so contents unverified. Created 2026-07-14 14:11Z,
immediately before `derive_overdue_at_read` (15:02) and `add_missing_fk_indexes`
(15:28) hit production — likely spun up to test those two, then abandoned. So it
almost certainly predates all three August migrations, including the two security
controls recovered in `027`. Good future use: a throwaway **restore target** to
prove a `pg_dump` actually restores. Not a SaaS baseline (see A3).
