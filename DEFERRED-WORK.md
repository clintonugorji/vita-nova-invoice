# Reycord — Deferred Work Register

Running list of known work that is **deliberately not done yet**. Every item was
found by inspection and is recorded with its evidence so it can be picked up cold.

Nothing here has been approved for execution. Items move out only when explicitly
approved. Append to this file as new findings land.

Last updated: 2026-10-11 · branch `saas-conversion` @ `6cc0bfd`

Status key: `OPEN` · `BLOCKED` (waiting on someone/something) · `APPROVED` (cleared to do) · `DONE`

---

## A. Blocks the SaaS conversion — resolve before any tenancy work

### A1 — Production frontend does not serve `RESOLVED` (2026-10-11)
Confirmed working. On 2026-10-06 between 23:51:57 and 23:52:35 UTC an authenticated
admin performed six sequential property deletions through the UI (`audit_log`,
actor `9399f705…`, role `admin`). Six deletes 5-10s apart is a person clicking, so
the frontend was reachable and functional roughly 8.5h after the checkpoint. Owner
confirmed on 2026-10-11 that he reached it on the 6th.

Original symptom was therefore intermittent or specific to how it was being reached,
not a dead deployment. Root cause never identified: `edge_logs` retains only 24h so
the 6 Oct traffic is gone, and the Vercel connection is still unauthorized for the
`reycord` project (`get_project` → 404 again on 2026-10-11), so deployment
protection and env vars remain unreadable. Reopen if it recurs.

Note: no browser traffic in the 24h to 2026-10-11 — only the 09:00 cron. That is
low usage, not an outage.

### A1b — Six property deletions (2026-10-06) `RESOLVED — not an incident`
`properties` went 16 → 10. Owner confirmed on 2026-10-11 the deletions were
intentional: clearing out imported property records. All six were status
`available`, none sold, `sales` still 0, so no financial records were orphaned.
No recovery needed.

Worth keeping for the lesson: `properties` has no `deleted_at`, so these were hard
deletes on a database with no automated backup and no PITR. They remain recoverable
only because migration `015`'s `audit_log` captured complete `old_data` for all six
(verified 6/6), plus the 2026-10-06 JSON export. That was luck, not design — see A2.
Also note the business row total still read 65 before and after (properties −6,
audit_log +6), so a totals-only check would have missed it.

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

### B4 — PostgREST timeout on the reminders query `OPEN — worsening`
Now **2 occurrences in 24h** (2026-10-11 02:47 and 09:12), up from 1 on 2026-10-06.
The 09:12 one lands immediately after the cron. That query nests four levels of
embeds (`client`, `schedule`, `sale→property`). Still not user-facing, but it is a
pattern now rather than a one-off — stop treating it as noise. Flatten the query or
split the embeds.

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

---

## E. Messaging — make it stand alone, then test send/receive

Next line of work, opened 2026-10-11 at the owner's direction. The messaging layer
was built against a particular company's accounts and has never been tested
end-to-end. Two separate problems: **ownership** (whose accounts send) and
**coverage** (receiving is not built).

### E1 — WhatsApp templates are registered under the old company's Meta account `OPEN`
`src/lib/whatsapp.ts` defines four templates by name only —
`invoice_notification`, `payment_due_reminder`, `payment_overdue`,
`payment_confirmation` — and its own comment says to register them in
"Meta Business Manager → WhatsApp → Message Templates". Templates live on a
WhatsApp Business Account owned by a Meta Business, i.e. the original company's.
Standing alone needs: a Reycord Meta Business + WABA, a sending phone number, and
all four templates re-submitted and **approved** by Meta.

**Specific risk:** the code comments describe bodies ending "— Reycord", but the
rebrand (`221bbc4`) changed code, not Meta-side registrations. The approved text at
Meta most likely still says the old company name. Template bodies cannot be edited
freely after approval — verify before assuming, and expect re-submission.
Approval is not instant; this is the long-lead item of the whole effort.

### E2 — WhatsApp credentials are the old company's `OPEN`
`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`,
`WHATSAPP_WEBHOOK_VERIFY_TOKEN` all point at the original Meta app. New WABA means
all four are reissued, and the webhook URL must be re-registered with Meta.

### E3 — Inbound WhatsApp is not implemented at all `OPEN`
The owner asked about "sending and receiving". Receiving does not exist.
`src/app/api/whatsapp/webhook/route.ts` reads only `value.statuses` and handles
`sent | delivered | read | failed`. It never touches `value.messages`, so a client
replying to a Reycord WhatsApp message is silently discarded — 0 matches for
inbound handling. The signature verification, admin client and `whatsapp_messages`
update path are all sound; this is missing scope, not a defect.

Decide what receiving should mean before building: capture replies into
`whatsapp_messages`, thread them to a client, surface them in the dashboard, notify
someone? Also note the 24-hour customer service window — outside it, only approved
templates may be sent, so a reply UI needs that rule encoded.

### E4 — Reminder cron sends WhatsApp with an unnormalized phone `OPEN — real bug`
Verified inconsistency between the two send paths:
- `src/app/api/whatsapp/send/route.ts:102` calls `normalizePhone(phone)` and passes
  the result → correct (`080…` → `23480…`)
- `src/app/api/reminders/process/route.ts:61` passes `to: client.phone` **raw** →
  no normalization

`sendWhatsAppTemplate` only strips non-digits; it does not add the country code. So
manual sends work and automated reminders would send a local `080…` number straight
to Meta. Never caught because `payment_schedules` and `installment_reminders` are
both empty — the path has never fired with data. Fix before testing reminders, or
the first real test fails for a reason unrelated to configuration.
Cleanest fix: normalize inside `sendWhatsAppTemplate` so no caller can skip it.

### E5 — Email sender identity still belongs to the old company `OPEN`
`src/lib/mailer.ts` is in better shape than WhatsApp: `FROM_NAME` already comes from
`BRAND.emailName` ('Reycord'), and it prefers the Brevo HTTP API over SMTP with
genuinely good error messages. What is still coupled:
- `FROM_ADDRESS = EMAIL_FROM_ADDRESS ?? EMAIL_USER` — must be a sender **verified in
  Brevo** under a Reycord-controlled domain
- legacy `GMAIL_USER` / `GMAIL_APP_PASSWORD` are still read as fallbacks
- `RUNBOOK.md` records "Gmail SMTP — 500/day limit, no DKIM under
  `vitanovagroup.ng`" — deliverability is currently tied to the old domain
- `BRAND.supportEmail` is `support@reycord.com`; whether that domain exists and can
  receive mail is unverified

Standing alone needs a Reycord sending domain with SPF/DKIM/DMARC verified in Brevo.
Without DKIM on an own domain, invoices will land in spam — this is the item that
most affects whether customers actually see what the app sends.

### E6 — Inbound email is not implemented `OPEN`
Email is send-only. `email_history` logs sends; there is no inbound route, parser or
webhook. If "receiving" includes clients replying to an invoice email, that is new
scope (Brevo inbound parsing or a dedicated mailbox).

### E7 — Graph API pinned to v18.0 `OPEN`
`src/lib/whatsapp.ts:3` → `https://graph.facebook.com/v18.0`. Meta retires versions
on a rolling ~2-year schedule; v18.0 is old. Check its status and bump while the
messaging work is open, rather than discovering it as an outage.

### E8 — Nigeria-only phone normalization `OPEN — matters for SaaS`
`normalizePhone` hardcodes the `+234` rule (leading `0`, 11 digits → `234…`).
Correct for today's single-country use. For multi-tenant SaaS with any non-Nigerian
tenant it is wrong. Needs a per-tenant default country or full E.164 input.

### E9 — Messaging architecture `DECIDED 2026-10-11 — Option B (per-tenant credentials)`
Today there is **one global set** of WhatsApp and email credentials, so every message
sends as Reycord. Under multi-tenancy that forces a choice:

- **Platform sends on behalf of tenants** — one Reycord WABA and sending domain,
  tenant name as a template parameter. Simple, one approval cycle, cheap; but all
  tenants share sender reputation and one tenant's spam complaints hurt everyone,
  and messages read as "from Reycord" not from the tenant's business.
- **Per-tenant credentials** — each tenant brings their own WABA/sender. Proper
  isolation and tenant-branded messages; but every tenant needs a Meta Business and
  template approval before they can send anything, which is a brutal onboarding
  step, and credentials then become per-tenant secrets to store and rotate.

**Owner chose Option B: per-tenant credentials.** Each tenant brings their own
WhatsApp Business Account and verified email sender.

Consequences now locked in for the tenancy schema:
- tenant-scoped storage for WhatsApp credentials (WABA/phone number id, access
  token, app secret, webhook verify token) and email sender (Brevo key or SMTP,
  from-address)
- those are **secrets**, so they need encryption at rest and must never be
  readable through RLS by tenant members other than owners/admins
- the webhook route must resolve *which tenant* an incoming Meta event belongs to,
  since one endpoint now serves many WABAs
- template names stay shared (every tenant registers the same four), but approval
  status becomes per-tenant state the app must track and surface
- onboarding gains a hard dependency: a tenant cannot send anything until their own
  Meta approval lands

**Recommended refinement, not yet decided:** build the schema for B but allow a
platform fallback sender, so a tenant can operate from day one and switch to their
own credentials once approved. Keeps B as the end state without making Meta's
approval queue a launch blocker. Raise with owner before schema design.
