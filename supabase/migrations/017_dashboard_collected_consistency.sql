-- ============================================================
-- 017 — Dashboard consistency: "total collected" must use the same
-- base as "contract value" and "outstanding" — i.e. exclude payments
-- belonging to soft-deleted (archived) sales. Invoice-only payments
-- (no sale_id) are still counted. Idempotent.
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_stats()
RETURNS JSON AS $$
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
    'overdue_invoices',     (SELECT COUNT(*) FROM invoices WHERE status = 'overdue' AND deleted_at IS NULL),
    'total_payments',       (SELECT COUNT(*) FROM payments)
  );
$$ LANGUAGE sql SECURITY INVOKER STABLE SET search_path = public, pg_temp;
