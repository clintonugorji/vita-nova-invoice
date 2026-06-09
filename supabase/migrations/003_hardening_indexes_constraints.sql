-- ============================================================
-- 003 — DATABASE HARDENING: indexes, constraints, FK fixes
-- Run in Supabase → SQL Editor
-- Safe to run multiple times (idempotent)
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. Performance Indexes (avoid full table scans at >5k rows)
-- ────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_invoices_client_id      ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status         ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_due_date       ON invoices(due_date);
CREATE INDEX IF NOT EXISTS idx_invoices_created_at     ON invoices(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice   ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_sale_id        ON payments(sale_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_date   ON payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_sales_client_id         ON sales(client_id);
CREATE INDEX IF NOT EXISTS idx_sales_property_id       ON sales(property_id);
CREATE INDEX IF NOT EXISTS idx_receipts_payment_id     ON receipts(payment_id);
CREATE INDEX IF NOT EXISTS idx_email_history_ref       ON email_history(reference_id);

-- ────────────────────────────────────────────────────────────
-- 2. Uniqueness constraints — prevent duplicate data
-- ────────────────────────────────────────────────────────────

-- Unique client emails (case-insensitive). Skips creation if duplicates exist.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_clients_email_unique') THEN
    -- Only create if no duplicates exist
    IF NOT EXISTS (
      SELECT LOWER(email) FROM clients GROUP BY LOWER(email) HAVING COUNT(*) > 1
    ) THEN
      CREATE UNIQUE INDEX idx_clients_email_unique ON clients(LOWER(email));
    END IF;
  END IF;
END $$;

-- Unique (estate_name, plot_number) — but only when plot_number is not null
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_properties_estate_plot_unique') THEN
    IF NOT EXISTS (
      SELECT estate_name, plot_number FROM properties
      WHERE plot_number IS NOT NULL
      GROUP BY estate_name, plot_number HAVING COUNT(*) > 1
    ) THEN
      CREATE UNIQUE INDEX idx_properties_estate_plot_unique
        ON properties(estate_name, plot_number)
        WHERE plot_number IS NOT NULL;
    END IF;
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────
-- 3. Value constraints — block invalid data at DB level
-- ────────────────────────────────────────────────────────────
DO $$ BEGIN
  ALTER TABLE payments    ADD CONSTRAINT payments_amount_positive    CHECK (amount > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE sales       ADD CONSTRAINT sales_price_positive        CHECK (sale_price > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE properties  ADD CONSTRAINT properties_price_positive   CHECK (selling_price > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE invoices    ADD CONSTRAINT invoices_vat_range          CHECK (vat_rate >= 0 AND vat_rate <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE invoices    ADD CONSTRAINT invoices_discount_nonneg    CHECK (discount >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE invoices    ADD CONSTRAINT invoices_due_after_invoice  CHECK (due_date >= invoice_date);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ────────────────────────────────────────────────────────────
-- 4. FK cascade fixes — properly clean up on sale delete
-- ────────────────────────────────────────────────────────────

-- payments → sales: CASCADE so deleting a sale removes its payments
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_sale_id_fkey;
ALTER TABLE payments ADD CONSTRAINT payments_sale_id_fkey
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE;

-- receipts → payments: CASCADE
ALTER TABLE receipts DROP CONSTRAINT IF EXISTS receipts_payment_id_fkey;
ALTER TABLE receipts ADD CONSTRAINT receipts_payment_id_fkey
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE;

-- invoices → sales: SET NULL (keep invoice even if sale deleted)
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_sale_id_fkey;
ALTER TABLE invoices ADD CONSTRAINT invoices_sale_id_fkey
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE SET NULL;

-- ────────────────────────────────────────────────────────────
-- 5. View for correct invoice totals (subtotal - discount + VAT)
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW invoice_with_totals AS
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
GROUP BY i.id;

-- ────────────────────────────────────────────────────────────
-- 6. add invoice_id to payments (for invoices with no sale linked)
-- ────────────────────────────────────────────────────────────
ALTER TABLE payments ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments(invoice_id);

-- Make sale_id nullable so payment can be tied to invoice only
ALTER TABLE payments ALTER COLUMN sale_id DROP NOT NULL;
DO $$ BEGIN
  ALTER TABLE payments ADD CONSTRAINT payments_has_target
    CHECK (sale_id IS NOT NULL OR invoice_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
