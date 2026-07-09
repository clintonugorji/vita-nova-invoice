# Disaster Recovery Plan — Reycord Invoice System

*Last updated: June 2026. Review quarterly.*

## What we protect

All financial records live in Supabase project **VNG Invoice** (`byqkuyvnuxmgtnkiqzzf`, eu-west-2).
The application code lives at `github.com/clintonugorji/vita-nova-invoice` and deploys via Vercel.
Code is fully recoverable from GitHub at any time — **the database is the only thing that can be lost.**

## Layers of protection

| Layer | What | Frequency | Where |
|---|---|---|---|
| 1 | Supabase automated backups | Daily | Supabase (requires **Pro plan** — not active until upgraded) |
| 2 | CSV data export (Settings → Data Export) | Monthly, by admin | Google Drive / company storage, outside Supabase |
| 3 | Migrations in git (`supabase/migrations/`) | Every change | GitHub — rebuilds the full schema from scratch |

Layer 2 + 3 together can rebuild the entire system even with no Supabase backup:
schema from migrations, data from CSVs.

## If the database is lost or corrupted

**Who acts:** the admin (currently the "Vita Nova" account holder).
**Who to inform:** Company Owner and finance lead, immediately.

### Preferred path (Supabase Pro backup exists)
1. Supabase Dashboard → project → **Database → Backups**.
2. Restore the most recent backup (or point-in-time, if PITR enabled).
3. Verify: dashboard totals, latest payments, latest invoices match expectations.
4. Anything entered after the backup point must be re-entered from receipts/bank records.

### Fallback path (no Supabase backup — rebuild from exports)
1. Create a new Supabase project (same region, eu-west-2).
2. Apply all migrations in order: `supabase/migrations/001 … latest` (via Supabase SQL editor or CLI).
3. Re-import the latest monthly CSV export, table by table, **in this order**
   (FK dependencies): `clients → properties → sales → payments → invoices →
   invoice_items → receipts → payment_schedules`. Use Supabase Table Editor → Insert → Import CSV.
4. Recreate user accounts (Auth → Users), set roles in `profiles`.
5. Update Vercel env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`) to the new project and redeploy.
6. Verify as above; re-enter anything newer than the export.

**Expected downtime:** preferred path ~1 hour; fallback path ~half a day.
**Expected data loss:** preferred ≤24h (≤ minutes with PITR); fallback ≤1 month — which is why the monthly export must actually happen.

## If Vercel is down
Nothing is lost — wait it out, or redeploy from GitHub to any Next.js host. No action needed on data.

## If email (Brevo) is down
Invoices/receipts can still be downloaded as PDF and sent manually. Failed sends are logged in Email History; resend when service returns.

## If the admin account is lost
A second admin account must exist (see operations checklist). Either admin can manage the other from the Users page. If both are lost: Supabase Dashboard → Authentication → Users → reset password, then fix `profiles.role` via SQL editor.

## Quarterly restore test
Once on Supabase Pro: restore the latest backup into a **scratch** Supabase project (never the live one), confirm row counts match production, then delete the scratch project. ~30 minutes. A backup that has never been restored is a hypothesis, not a safety net.

---

# Monthly Operations Checklist

Run on the 1st working day of each month (admin, ~45 min):

1. **Close the prior accounting period** — Settings → Accounting Periods → pick last month → Close Period.
2. **Export all data** — Settings → Data Export → Export All Data → store the CSVs in company storage (not on this system).
3. **Verify backups** (once on Pro) — Supabase → Database → Backups → confirm yesterday's backup exists.
4. **Reconcile the bank** — Reconciliation page → import last month's statement → match or ignore every credit until "Unmatched" is zero.
5. **Review receivables** — Receivables page → export CSV → flag 61–90 and 90+ buckets for collection follow-up.
6. **Review users** — Users page → remove leavers, confirm roles are right; confirm a second admin still exists.
7. **Check email health** — Email History → investigate any failed sends; Brevo dashboard → bounce/spam rate under 5%.
8. **Skim the audit log** — Supabase SQL editor: `select * from audit_log order by at desc limit 100` — look for unexpected actors or after-hours changes.

Quarterly, add: restore test (above), rotate `CRON_SECRET` and SMTP credentials, `npm audit` and dependency update, re-check Supabase security advisors.
