# Reycord — Operations Runbook

## Production Stack

| Component | Service | Notes |
|---|---|---|
| Hosting | Vercel | Project: `reycord` (formerly `vngfinance`) |
| Database | Supabase | Postgres + RLS + Storage + pg_cron |
| Email | Gmail SMTP (nodemailer) | App Password auth |
| WhatsApp | Meta WhatsApp Business Cloud API | Phone + access token |
| DNS | (TBD when custom domain added) | — |

---

## Recovery Procedures

### If the live site shows a 500 error

1. **Check Vercel deployments**: https://vercel.com/clintonugorji7-8448s-projects/vng-invoice-system
2. **Roll back to last green build**: Vercel → Deployments → click the previous successful one → "Promote to production"
3. **Check Supabase status**: https://status.supabase.com

### If the database is corrupted or accidentally deleted

1. **Supabase Daily Backups**: Dashboard → Database → Backups (Pro plan only — confirm tier)
2. **Point-in-time recovery**: Available within 7 days on Pro plan
3. **Manual export**: Run `pg_dump` weekly to a separate cold backup (not yet automated — Week 2 of roadmap)

### If email stops sending

1. Verify `GMAIL_APP_PASSWORD` in Vercel env still works
2. Check Gmail daily send count (limit 500/day for free; 2,000 for Workspace)
3. Confirm the Gmail account isn't suspended
4. If urgent: temporarily switch `mailer.ts` back to Resend or another provider

### If WhatsApp messages stop delivering

1. Check Meta Business Manager → WhatsApp → Insights
2. Verify access token hasn't expired (60 days for system tokens)
3. Confirm message templates aren't paused or rejected

### Code rollback (last resort)

```bash
git tag -l                           # find a backup tag
git reset --hard <tag-name>
git push --force origin master       # ⚠️ destroys forward commits
```

Pre-deploy backup tags follow pattern: `pre-hardening-backup-YYYYMMDD-HHMMSS`

---

## Environment Variables (must be set in Vercel)

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
GMAIL_USER
GMAIL_APP_PASSWORD
EMAIL_FROM_NAME
EMAIL_FROM_ADDRESS
NEXT_PUBLIC_APP_URL
NEXT_PUBLIC_COMPANY_*           (NAME, ADDRESS, PHONE, EMAIL, WEBSITE)
NEXT_PUBLIC_BANK_NAME / ACCOUNT_NAME / ACCOUNT_NO
WHATSAPP_ACCESS_TOKEN           (optional)
WHATSAPP_PHONE_NUMBER_ID        (optional)
WHATSAPP_APP_SECRET             (optional, but REQUIRED in production for webhook verification)
WHATSAPP_WEBHOOK_VERIFY_TOKEN
```

---

## Database Migration Order

Run in this order in Supabase SQL Editor:

1. `001_initial.sql` (already done)
2. `002_whatsapp.sql` (already done)
3. `003_hardening_indexes_constraints.sql`
4. `004_rls_lockdown.sql`
5. `005_storage_private.sql`
6. `006_atomic_invoice_update.sql`
7. `007_overdue_cron.sql`
8. `008_dashboard_rpc.sql`

After running 003, verify no duplicate client emails exist:
```sql
SELECT LOWER(email), COUNT(*) FROM clients GROUP BY LOWER(email) HAVING COUNT(*) > 1;
```

---

## On-Call Quick Checks

- Site up: `curl -I https://vng-invoice-system.vercel.app`
- DB reachable: log in to Supabase dashboard
- Email working: send a test invoice email and check Vercel function logs
- WhatsApp working: send a test message from `/whatsapp` page and verify webhook status

---

## Known Limitations (as of this hardening pass)

- No automated backups outside Supabase's defaults
- No Sentry/Logflare error tracking yet (`logError` writes to console only)
- Rate limiter is per-instance memory — won't fully cap a determined abuser across multiple cold starts
- Gmail SMTP — 500/day limit, no DKIM under `vitanovagroup.ng` domain
- Public invoice tokens never expire (revocation not yet supported)
