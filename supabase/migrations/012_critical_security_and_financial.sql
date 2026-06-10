-- ============================================================
-- 012 — CRITICAL HARDENING: security holes + financial integrity
-- Idempotent. Safe to run multiple times. Run in Supabase → SQL Editor
-- (or applied via MCP apply_migration).
--
-- Covers audit issues: C1, C2, C3, C4, H1, H3 + search_path advisories.
-- Does NOT modify existing data rows.
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- C2 — invoice_with_totals leaked to anon via SECURITY DEFINER view
-- Switch to invoker semantics (respects RLS of the querying user)
-- and revoke the anon grant. Authenticated staff still read it.
-- ────────────────────────────────────────────────────────────
ALTER VIEW invoice_with_totals SET (security_invoker = on);
REVOKE ALL ON invoice_with_totals FROM anon;

-- ────────────────────────────────────────────────────────────
-- C1 — anon could execute schedule/allocation functions
-- generate_payment_schedule DELETEs then rewrites a sale's schedule.
-- Keep `authenticated` (SaleForm + payment trigger need it); drop `anon`.
-- Cron-only functions: revoke from both anon and authenticated.
-- ────────────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION
  generate_payment_schedule(uuid, integer, text, date, numeric) FROM anon;
REVOKE EXECUTE ON FUNCTION
  allocate_payment_to_schedule(uuid) FROM anon;

REVOKE EXECUTE ON FUNCTION mark_overdue_invoices()        FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION mark_overdue_installments()    FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION queue_installment_reminders()  FROM anon, authenticated;

-- ────────────────────────────────────────────────────────────
-- Advisory 0011 — pin search_path on all flagged functions
-- (prevents search_path injection against SECURITY DEFINER funcs)
-- ────────────────────────────────────────────────────────────
ALTER FUNCTION generate_invoice_number()        SET search_path = public, pg_temp;
ALTER FUNCTION generate_receipt_number()        SET search_path = public, pg_temp;
ALTER FUNCTION update_updated_at()              SET search_path = public, pg_temp;
ALTER FUNCTION get_my_role()                    SET search_path = public, pg_temp;
ALTER FUNCTION mark_overdue_invoices()          SET search_path = public, pg_temp;
ALTER FUNCTION mark_overdue_installments()      SET search_path = public, pg_temp;
ALTER FUNCTION queue_installment_reminders()    SET search_path = public, pg_temp;
ALTER FUNCTION trg_allocate_payment()           SET search_path = public, pg_temp;
ALTER FUNCTION allocate_payment_to_schedule(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION generate_payment_schedule(uuid, integer, text, date, numeric)
                                                SET search_path = public, pg_temp;
ALTER FUNCTION update_invoice_atomic(uuid, jsonb, jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION mark_invoice_paid(uuid, numeric, date, text, text)
                                                SET search_path = public, pg_temp;

-- ────────────────────────────────────────────────────────────
-- C4 — block overpayment beyond the sale price (sale-linked payments)
-- Preserves "pay any amount until completion"; rejects only payments
-- that would push cumulative paid ABOVE sale_price. BEFORE INSERT,
-- so existing rows are never re-validated.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION enforce_no_overpayment()
RETURNS TRIGGER AS $$
DECLARE
  v_sale_price NUMERIC;
  v_already_paid NUMERIC;
BEGIN
  IF NEW.sale_id IS NULL THEN
    RETURN NEW;  -- invoice-only payments are not bounded by a sale price
  END IF;

  SELECT sale_price INTO v_sale_price FROM sales WHERE id = NEW.sale_id;
  IF v_sale_price IS NULL THEN
    RETURN NEW;  -- defensive: no sale, nothing to bound
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_already_paid
  FROM payments WHERE sale_id = NEW.sale_id;

  IF v_already_paid + NEW.amount > v_sale_price THEN
    RAISE EXCEPTION
      'Payment of % would exceed the outstanding balance. Sale price %, already paid %, remaining %.',
      NEW.amount, v_sale_price, v_already_paid, (v_sale_price - v_already_paid)
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS payments_no_overpayment ON payments;
CREATE TRIGGER payments_no_overpayment
  BEFORE INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION enforce_no_overpayment();

-- ────────────────────────────────────────────────────────────
-- H1 — mark_invoice_paid should only set 'paid' when actually covered
-- Computes the invoice total from its items (+VAT, -discount) and
-- sets status='paid' only if the amount covers it; else 'sent'.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION mark_invoice_paid(
  p_invoice_id UUID,
  p_amount NUMERIC,
  p_payment_date DATE,
  p_payment_method TEXT,
  p_reference TEXT
)
RETURNS UUID AS $$
DECLARE
  v_invoice invoices%ROWTYPE;
  v_payment_id UUID;
  v_subtotal NUMERIC;
  v_total_due NUMERIC;
  v_new_status TEXT;
BEGIN
  SELECT * INTO v_invoice FROM invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  -- Invoice total = (subtotal - discount) * (1 + vat/100)
  SELECT COALESCE(SUM(quantity * unit_price), 0) INTO v_subtotal
  FROM invoice_items WHERE invoice_id = p_invoice_id;

  v_total_due := GREATEST(v_subtotal - COALESCE(v_invoice.discount, 0), 0)
                 * (1 + COALESCE(v_invoice.vat_rate, 0) / 100.0);

  INSERT INTO payments (sale_id, invoice_id, amount, payment_date, payment_method, reference_number)
  VALUES (v_invoice.sale_id, p_invoice_id, p_amount, p_payment_date, p_payment_method, p_reference)
  RETURNING id INTO v_payment_id;

  INSERT INTO receipts (payment_id, client_id)
  VALUES (v_payment_id, v_invoice.client_id);

  -- Only mark fully paid when the amount covers the invoice total
  v_new_status := CASE WHEN p_amount >= v_total_due THEN 'paid' ELSE 'sent' END;
  UPDATE invoices SET status = v_new_status, updated_at = NOW() WHERE id = p_invoice_id;

  RETURN v_payment_id;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp;

-- ────────────────────────────────────────────────────────────
-- H3 — prevent the same property being sold to multiple clients
-- (verified 0 existing violations before adding)
-- ────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_property_unique ON sales(property_id);

-- ────────────────────────────────────────────────────────────
-- C3 — coherent dashboard aggregation (single SQL pass)
-- Revenue basis = contracted sale value. Outstanding is clamped
-- PER SALE so an overpaid sale can't mask another's balance.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION dashboard_stats()
RETURNS JSON AS $$
  SELECT json_build_object(
    'total_clients',        (SELECT COUNT(*) FROM clients),
    'total_properties',     (SELECT COUNT(*) FROM properties),
    'properties_sold',      (SELECT COUNT(*) FROM properties WHERE status = 'sold'),
    'total_contract_value', (SELECT COALESCE(SUM(sale_price), 0) FROM sales),
    'total_collected',      (SELECT COALESCE(SUM(amount), 0) FROM payments),
    'outstanding_balance',  (
        SELECT COALESCE(SUM(GREATEST(s.sale_price - COALESCE(p.paid, 0), 0)), 0)
        FROM sales s
        LEFT JOIN (SELECT sale_id, SUM(amount) AS paid FROM payments GROUP BY sale_id) p
          ON p.sale_id = s.id
    ),
    'invoiced_value',       (SELECT COALESCE(SUM(total_due), 0) FROM invoice_with_totals WHERE status != 'draft'),
    'invoices_sent',        (SELECT COUNT(*) FROM invoices WHERE status != 'draft'),
    'overdue_invoices',     (SELECT COUNT(*) FROM invoices WHERE status = 'overdue'),
    'total_payments',       (SELECT COUNT(*) FROM payments)
  );
$$ LANGUAGE sql SECURITY INVOKER STABLE SET search_path = public, pg_temp;

-- Monthly series for the revenue chart, computed server-side
-- (replaces the page pulling ALL sales + ALL payments into the browser)
CREATE OR REPLACE FUNCTION dashboard_monthly(p_months INT DEFAULT 6)
RETURNS TABLE (month DATE, revenue NUMERIC, collected NUMERIC) AS $$
  WITH months AS (
    SELECT date_trunc('month', CURRENT_DATE) - (INTERVAL '1 month' * g) AS m
    FROM generate_series(0, GREATEST(p_months, 1) - 1) g
  )
  SELECT
    m.m::DATE AS month,
    COALESCE((SELECT SUM(s.sale_price) FROM sales s
              WHERE date_trunc('month', s.purchase_date) = m.m), 0) AS revenue,
    COALESCE((SELECT SUM(p.amount) FROM payments p
              WHERE date_trunc('month', p.payment_date) = m.m), 0) AS collected
  FROM months m
  ORDER BY m.m;
$$ LANGUAGE sql SECURITY INVOKER STABLE SET search_path = public, pg_temp;
