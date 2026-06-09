-- ============================================================
-- 008 — Dashboard aggregation RPC (replaces client-side aggregation)
-- Run in Supabase → SQL Editor
-- ============================================================

CREATE OR REPLACE FUNCTION dashboard_stats()
RETURNS JSON AS $$
DECLARE
  result JSON;
BEGIN
  SELECT json_build_object(
    'total_clients',       (SELECT COUNT(*) FROM clients),
    'total_properties',    (SELECT COUNT(*) FROM properties),
    'properties_sold',     (SELECT COUNT(*) FROM properties WHERE status = 'sold'),
    'total_revenue',       (SELECT COALESCE(SUM(total_due), 0) FROM invoice_with_totals WHERE status != 'draft'),
    'total_paid',          (SELECT COALESCE(SUM(amount), 0)    FROM payments),
    'invoices_sent',       (SELECT COUNT(*) FROM invoices WHERE status != 'draft'),
    'overdue_invoices',    (SELECT COUNT(*) FROM invoices WHERE status = 'overdue'),
    'total_payments',      (SELECT COUNT(*) FROM payments)
  ) INTO result;
  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER STABLE;
