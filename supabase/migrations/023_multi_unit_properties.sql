-- ============================================================
-- 023 — Multi-unit properties
-- A property is an estate/development that may contain many units
-- (e.g. Katampe Hilltop with 20 units under one Property ID).
--   • properties.total_units: how many units exist. NULL = unknown,
--     which means sales are never capacity-blocked for it.
--   • sales.unit_number: which unit this buyer purchased.
--   • The same unit cannot be sold twice (active sales only).
--   • Property status flips to 'sold' automatically ONLY when
--     active sales reach total_units; archiving a sale frees it again.
-- Idempotent.
-- ============================================================

ALTER TABLE properties ADD COLUMN IF NOT EXISTS total_units INTEGER
  CHECK (total_units IS NULL OR total_units > 0);

ALTER TABLE sales ADD COLUMN IF NOT EXISTS unit_number TEXT;

-- The old rule (one sale per property, ever) is wrong for multi-unit estates
DROP INDEX IF EXISTS idx_sales_property_unique;

-- New rule: a specific unit within a property can only have one active sale
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_property_unit_unique
  ON sales(property_id, lower(unit_number))
  WHERE deleted_at IS NULL AND unit_number IS NOT NULL;

-- ── Capacity guard: block a new sale only when the property is full ──
CREATE OR REPLACE FUNCTION enforce_property_capacity()
RETURNS TRIGGER AS $$
DECLARE
  v_total  INTEGER;
  v_active INTEGER;
BEGIN
  SELECT total_units INTO v_total FROM properties WHERE id = NEW.property_id;
  IF v_total IS NOT NULL THEN
    SELECT COUNT(*) INTO v_active FROM sales
    WHERE property_id = NEW.property_id AND deleted_at IS NULL
      AND id IS DISTINCT FROM NEW.id;
    IF v_active >= v_total THEN
      RAISE EXCEPTION 'All % unit(s) of this property are already sold.', v_total
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS sales_property_capacity ON sales;
CREATE TRIGGER sales_property_capacity
  BEFORE INSERT OR UPDATE OF property_id ON sales
  FOR EACH ROW EXECUTE FUNCTION enforce_property_capacity();

-- ── Status sync: 'sold' means SOLD OUT, and only when total_units is known ──
CREATE OR REPLACE FUNCTION sync_property_sold_status(p_property_id UUID)
RETURNS VOID AS $$
DECLARE
  v_total  INTEGER;
  v_active INTEGER;
BEGIN
  SELECT total_units INTO v_total FROM properties WHERE id = p_property_id;
  IF v_total IS NULL THEN RETURN; END IF;   -- unknown capacity: never auto-flip
  SELECT COUNT(*) INTO v_active FROM sales
  WHERE property_id = p_property_id AND deleted_at IS NULL;
  IF v_active >= v_total THEN
    UPDATE properties SET status = 'sold' WHERE id = p_property_id AND status <> 'sold';
  ELSE
    -- frees up when a sale is archived; respects a manual 'reserved'
    UPDATE properties SET status = 'available' WHERE id = p_property_id AND status = 'sold';
  END IF;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION sales_sync_property_status()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM sync_property_sold_status(NEW.property_id);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.property_id IS DISTINCT FROM NEW.property_id THEN
    PERFORM sync_property_sold_status(OLD.property_id);
  END IF;
  IF TG_OP = 'DELETE' THEN
    PERFORM sync_property_sold_status(OLD.property_id);
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS sales_property_status_sync ON sales;
CREATE TRIGGER sales_property_status_sync
  AFTER INSERT OR UPDATE OF deleted_at, property_id OR DELETE ON sales
  FOR EACH ROW EXECUTE FUNCTION sales_sync_property_status();

-- Also resync when total_units itself is set/changed on a property
CREATE OR REPLACE FUNCTION properties_units_changed()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.total_units IS DISTINCT FROM OLD.total_units THEN
    PERFORM sync_property_sold_status(NEW.id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS properties_units_sync ON properties;
CREATE TRIGGER properties_units_sync
  AFTER UPDATE OF total_units ON properties
  FOR EACH ROW EXECUTE FUNCTION properties_units_changed();

-- ── Receipt snapshot label now includes the unit ──
CREATE OR REPLACE FUNCTION snapshot_receipt()
RETURNS TRIGGER AS $$
DECLARE
  v_payment   payments%ROWTYPE;
  v_sale      sales%ROWTYPE;
  v_property  properties%ROWTYPE;
  v_total_paid NUMERIC;
BEGIN
  SELECT * INTO v_payment FROM payments WHERE id = NEW.payment_id;

  IF NEW.amount IS NULL AND v_payment.id IS NOT NULL THEN
    NEW.amount := v_payment.amount;
  END IF;

  IF v_payment.sale_id IS NOT NULL THEN
    SELECT * INTO v_sale FROM sales WHERE id = v_payment.sale_id;
    IF v_sale.id IS NOT NULL THEN
      NEW.sale_price := COALESCE(NEW.sale_price, v_sale.sale_price);

      SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
      FROM payments WHERE sale_id = v_sale.id;
      NEW.outstanding_at_issue :=
        COALESCE(NEW.outstanding_at_issue, GREATEST(v_sale.sale_price - v_total_paid, 0));

      SELECT * INTO v_property FROM properties WHERE id = v_sale.property_id;
      IF v_property.id IS NOT NULL THEN
        NEW.property_label := COALESCE(
          NEW.property_label,
          v_property.estate_name
            || COALESCE(' — Plot ' || v_property.plot_number, '')
            || COALESCE(' — Unit ' || v_sale.unit_number, '')
            || COALESCE(' (' || v_property.plot_size || ')', '')
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;
