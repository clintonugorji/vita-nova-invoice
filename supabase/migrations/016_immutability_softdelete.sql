-- ============================================================
-- 016 — Issued-document immutability, soft-delete, no money-cascade
-- (CTO blocker #3). Idempotent.
-- ============================================================

-- ── Soft-delete columns ─────────────────────────────────────
ALTER TABLE sales    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_sales_not_deleted    ON sales(id)    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_not_deleted ON invoices(id) WHERE deleted_at IS NULL;

-- ── No money-cascade: deleting a sale must never wipe payments/receipts ──
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_sale_id_fkey;
ALTER TABLE payments ADD CONSTRAINT payments_sale_id_fkey
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE RESTRICT;

ALTER TABLE receipts DROP CONSTRAINT IF EXISTS receipts_payment_id_fkey;
ALTER TABLE receipts ADD CONSTRAINT receipts_payment_id_fkey
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE RESTRICT;

-- ── Issued invoices are immutable (financial fields) ────────
CREATE OR REPLACE FUNCTION enforce_invoice_immutable()
RETURNS TRIGGER AS $$
BEGIN
  -- Once an invoice leaves 'draft', its money-bearing fields are frozen.
  -- Status, notes, due_date, public_token, deleted_at, updated_at stay editable
  -- (status transitions, soft-delete, online-link generation).
  IF OLD.status <> 'draft' THEN
    IF NEW.vat_rate    IS DISTINCT FROM OLD.vat_rate
    OR NEW.discount    IS DISTINCT FROM OLD.discount
    OR NEW.client_id   IS DISTINCT FROM OLD.client_id
    OR NEW.sale_id     IS DISTINCT FROM OLD.sale_id
    OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date THEN
      RAISE EXCEPTION 'Invoice % has been issued (%) and its amounts can no longer be edited. Issue a credit note instead.',
        OLD.invoice_number, OLD.status USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS invoices_immutable ON invoices;
CREATE TRIGGER invoices_immutable BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION enforce_invoice_immutable();

-- Line items of an issued invoice cannot be added/changed/removed
CREATE OR REPLACE FUNCTION enforce_invoice_items_immutable()
RETURNS TRIGGER AS $$
DECLARE v_status TEXT; v_invoice UUID;
BEGIN
  v_invoice := COALESCE(NEW.invoice_id, OLD.invoice_id);
  SELECT status INTO v_status FROM invoices WHERE id = v_invoice;
  IF v_status IS NOT NULL AND v_status <> 'draft' THEN
    RAISE EXCEPTION 'Cannot modify line items of an issued invoice (status %). Issue a credit note instead.', v_status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS invoice_items_immutable ON invoice_items;
CREATE TRIGGER invoice_items_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON invoice_items
  FOR EACH ROW EXECUTE FUNCTION enforce_invoice_items_immutable();

-- ── Issued invoices cannot be hard-deleted (soft-delete instead) ──
CREATE OR REPLACE FUNCTION enforce_invoice_no_hard_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'Issued invoice % cannot be deleted; archive it (soft-delete) to preserve the audit trail.', OLD.invoice_number
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS invoices_no_hard_delete ON invoices;
CREATE TRIGGER invoices_no_hard_delete BEFORE DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION enforce_invoice_no_hard_delete();

-- The immutability trigger must not block setting deleted_at on issued
-- invoices — soft-delete only touches deleted_at, which is allowed above.

-- ── Hide soft-deleted rows from the revenue view ────────────
-- DROP+CREATE (not REPLACE) because i.* gains the new deleted_at column,
-- which shifts positions and REPLACE forbids that.
DROP VIEW IF EXISTS invoice_with_totals;
CREATE VIEW invoice_with_totals AS
SELECT
  i.*,
  COALESCE(SUM(ii.quantity * ii.unit_price), 0)                                    AS subtotal,
  GREATEST(COALESCE(SUM(ii.quantity * ii.unit_price), 0) - i.discount, 0)          AS discounted_subtotal,
  GREATEST(COALESCE(SUM(ii.quantity * ii.unit_price), 0) - i.discount, 0)
    * (i.vat_rate / 100.0)                                                         AS vat_amount,
  GREATEST(COALESCE(SUM(ii.quantity * ii.unit_price), 0) - i.discount, 0)
    * (1 + i.vat_rate / 100.0)                                                     AS total_due
FROM invoices i
LEFT JOIN invoice_items ii ON ii.invoice_id = i.id
WHERE i.deleted_at IS NULL
GROUP BY i.id;

ALTER VIEW invoice_with_totals SET (security_invoker = on);
REVOKE ALL ON invoice_with_totals FROM anon;

-- ── Exclude soft-deleted sales/invoices from dashboard aggregates ──
CREATE OR REPLACE FUNCTION dashboard_stats()
RETURNS JSON AS $$
  SELECT json_build_object(
    'total_clients',        (SELECT COUNT(*) FROM clients),
    'total_properties',     (SELECT COUNT(*) FROM properties),
    'properties_sold',      (SELECT COUNT(*) FROM properties WHERE status = 'sold'),
    'total_contract_value', (SELECT COALESCE(SUM(sale_price), 0) FROM sales WHERE deleted_at IS NULL),
    'total_collected',      (SELECT COALESCE(SUM(amount), 0) FROM payments),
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
