-- ============================================================
-- 019 — Accounting period close (CTO condition #6)
-- Once a month is closed, cash/documents dated within it are frozen,
-- so historical reports are reproducible. Corrections post to the open
-- period (reversals are dated today) — never by editing the past.
-- Idempotent.
-- ============================================================

CREATE TABLE IF NOT EXISTS accounting_periods (
  period_month DATE PRIMARY KEY,              -- first day of the closed month
  closed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_by    UUID
);

ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS accounting_periods_select ON accounting_periods;
CREATE POLICY accounting_periods_select ON accounting_periods
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
-- writes go through the admin-only RPCs below (which run as definer)

CREATE OR REPLACE FUNCTION is_period_closed(d DATE)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM accounting_periods WHERE period_month = date_trunc('month', d)::date);
$$ LANGUAGE sql STABLE SET search_path = public, pg_temp;

-- ── Admin RPCs to close / reopen a month ────────────────────
CREATE OR REPLACE FUNCTION close_period(p_month DATE)
RETURNS VOID AS $$
BEGIN
  IF get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins may close accounting periods.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO accounting_periods(period_month, closed_by)
  VALUES (date_trunc('month', p_month)::date, auth.uid())
  ON CONFLICT (period_month) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION reopen_period(p_month DATE)
RETURNS VOID AS $$
BEGIN
  IF get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins may reopen accounting periods.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM accounting_periods WHERE period_month = date_trunc('month', p_month)::date;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── Enforcement: payments (cash) — fully frozen in closed periods ──
CREATE OR REPLACE FUNCTION enforce_period_lock_payments()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF is_period_closed(OLD.payment_date) THEN
      RAISE EXCEPTION 'Period % is closed; this payment cannot be deleted.', to_char(OLD.payment_date, 'YYYY-MM')
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF is_period_closed(NEW.payment_date)
     OR (TG_OP = 'UPDATE' AND is_period_closed(OLD.payment_date)) THEN
    RAISE EXCEPTION 'Accounting period % is closed; record the entry in the current period instead.',
      to_char(NEW.payment_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS payments_period_lock ON payments;
CREATE TRIGGER payments_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION enforce_period_lock_payments();

-- ── Enforcement: invoices — no new invoice dated into a closed period ──
CREATE OR REPLACE FUNCTION enforce_period_lock_invoices()
RETURNS TRIGGER AS $$
BEGIN
  IF is_period_closed(NEW.invoice_date) THEN
    RAISE EXCEPTION 'Accounting period % is closed; cannot create an invoice dated in it.',
      to_char(NEW.invoice_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS invoices_period_lock ON invoices;
CREATE TRIGGER invoices_period_lock
  BEFORE INSERT ON invoices
  FOR EACH ROW EXECUTE FUNCTION enforce_period_lock_invoices();

-- ── Enforcement: sales — no new sale, and no value-change/archive of a
-- sale whose purchase_date is in a closed period (would alter closed revenue) ──
CREATE OR REPLACE FUNCTION enforce_period_lock_sales()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF is_period_closed(NEW.purchase_date) THEN
      RAISE EXCEPTION 'Accounting period % is closed; cannot create a sale dated in it.',
        to_char(NEW.purchase_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE: block value changes or archiving of a closed-period sale
  IF is_period_closed(OLD.purchase_date) AND (
       NEW.sale_price IS DISTINCT FROM OLD.sale_price
       OR NEW.purchase_date IS DISTINCT FROM OLD.purchase_date
       OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
     ) THEN
    RAISE EXCEPTION 'Accounting period % is closed; this sale''s value cannot be changed or archived.',
      to_char(OLD.purchase_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS sales_period_lock ON sales;
CREATE TRIGGER sales_period_lock
  BEFORE INSERT OR UPDATE ON sales
  FOR EACH ROW EXECUTE FUNCTION enforce_period_lock_sales();

-- Note: close/reopen provenance is captured by accounting_periods.closed_by /
-- closed_at. The generic audit_row_change() trigger is intentionally NOT attached
-- here because it reads NEW.id, and this table is keyed by period_month.
