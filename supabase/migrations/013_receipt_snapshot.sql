-- ============================================================
-- 013 — Receipt snapshots (audit integrity, issue H4)
-- A receipt is a legal artifact; it must NOT change when the
-- underlying sale is later edited. We snapshot the financial
-- state at issue time via a BEFORE INSERT trigger so both payment
-- flows (PaymentForm + mark_invoice_paid) are covered identically.
-- Columns are nullable → existing receipts fall back to live compute.
-- Idempotent.
-- ============================================================

ALTER TABLE receipts ADD COLUMN IF NOT EXISTS amount               NUMERIC(15,2);
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS sale_price           NUMERIC(15,2);
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS outstanding_at_issue NUMERIC(15,2);
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS property_label       TEXT;

CREATE OR REPLACE FUNCTION snapshot_receipt()
RETURNS TRIGGER AS $$
DECLARE
  v_payment   payments%ROWTYPE;
  v_sale      sales%ROWTYPE;
  v_property  properties%ROWTYPE;
  v_total_paid NUMERIC;
BEGIN
  SELECT * INTO v_payment FROM payments WHERE id = NEW.payment_id;

  -- Amount always comes from the linked payment
  IF NEW.amount IS NULL AND v_payment.id IS NOT NULL THEN
    NEW.amount := v_payment.amount;
  END IF;

  -- Sale-derived fields (only when the payment is tied to a sale)
  IF v_payment.sale_id IS NOT NULL THEN
    SELECT * INTO v_sale FROM sales WHERE id = v_payment.sale_id;
    IF v_sale.id IS NOT NULL THEN
      NEW.sale_price := COALESCE(NEW.sale_price, v_sale.sale_price);

      SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
      FROM payments WHERE sale_id = v_sale.id;   -- includes the just-inserted payment
      NEW.outstanding_at_issue :=
        COALESCE(NEW.outstanding_at_issue, GREATEST(v_sale.sale_price - v_total_paid, 0));

      SELECT * INTO v_property FROM properties WHERE id = v_sale.property_id;
      IF v_property.id IS NOT NULL THEN
        NEW.property_label := COALESCE(
          NEW.property_label,
          v_property.estate_name
            || COALESCE(' — Plot ' || v_property.plot_number, '')
            || COALESCE(' (' || v_property.plot_size || ')', '')
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS receipts_snapshot ON receipts;
CREATE TRIGGER receipts_snapshot
  BEFORE INSERT ON receipts
  FOR EACH ROW EXECUTE FUNCTION snapshot_receipt();
