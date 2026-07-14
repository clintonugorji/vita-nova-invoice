-- ============================================================
-- 025 — Overdue is derived from due_date at read time
-- The hourly mark_overdue_invoices() cron only flips a status flag,
-- so an invoice that passed its due date since the last run (or was
-- created backdated) showed as NOT overdue on the dashboard. The
-- stats now treat any unpaid, issued invoice past its due date as
-- overdue regardless of the flag. The cron stays (it keeps list
-- badges accurate) but no longer gates correctness. Idempotent.
-- ============================================================

CREATE OR REPLACE FUNCTION public.dashboard_stats()
RETURNS json
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT json_build_object(
    'total_clients',        (SELECT COUNT(*) FROM clients),
    'total_properties',     (SELECT COUNT(*) FROM properties),
    'properties_sold',      (SELECT COUNT(*) FROM properties WHERE status = 'sold'),
    'total_contract_value', (SELECT COALESCE(SUM(sale_price), 0) FROM sales WHERE deleted_at IS NULL),
    'total_collected',      (
        SELECT COALESCE(SUM(p.amount), 0)
        FROM payments p
        LEFT JOIN sales s ON s.id = p.sale_id
        WHERE p.sale_id IS NULL OR s.deleted_at IS NULL
    ),
    'outstanding_balance',  (
        SELECT COALESCE(SUM(GREATEST(s.sale_price - COALESCE(p.paid, 0), 0)), 0)
        FROM sales s
        LEFT JOIN (SELECT sale_id, SUM(amount) AS paid FROM payments GROUP BY sale_id) p
          ON p.sale_id = s.id
        WHERE s.deleted_at IS NULL
    ),
    'invoiced_value',       (SELECT COALESCE(SUM(total_due), 0) FROM invoice_with_totals WHERE status != 'draft'),
    'invoices_sent',        (SELECT COUNT(*) FROM invoices WHERE status != 'draft' AND deleted_at IS NULL),
    -- derived: unpaid issued invoices past due, whether or not the cron flagged them yet
    'overdue_invoices',     (SELECT COUNT(*) FROM invoices
                              WHERE status IN ('sent', 'overdue')
                                AND due_date < CURRENT_DATE
                                AND deleted_at IS NULL),
    'total_payments',       (SELECT COUNT(*) FROM payments)
  );
$function$;
