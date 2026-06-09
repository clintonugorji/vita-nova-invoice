-- Payment schedules: track installment plans per sale
CREATE TABLE IF NOT EXISTS payment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  installment_number INT NOT NULL,
  due_date DATE NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  paid_amount NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','partial','paid','overdue')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (sale_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_payment_schedules_sale ON payment_schedules(sale_id);
CREATE INDEX IF NOT EXISTS idx_payment_schedules_due ON payment_schedules(due_date) WHERE status <> 'paid';

ALTER TABLE payment_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY payment_schedules_select ON payment_schedules FOR SELECT TO authenticated USING (true);
CREATE POLICY payment_schedules_insert ON payment_schedules FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY payment_schedules_update ON payment_schedules FOR UPDATE TO authenticated USING (true);
CREATE POLICY payment_schedules_delete ON payment_schedules FOR DELETE TO authenticated USING (get_my_role() = 'admin');

-- Generate a schedule for a sale.
-- frequency: 'monthly' | 'quarterly' | 'biannual' | 'annual'
CREATE OR REPLACE FUNCTION generate_payment_schedule(
  p_sale_id UUID,
  p_num_installments INT,
  p_frequency TEXT,
  p_start_date DATE,
  p_down_payment NUMERIC DEFAULT 0
) RETURNS SETOF payment_schedules AS $$
DECLARE
  v_sale_price NUMERIC;
  v_remaining NUMERIC;
  v_per_installment NUMERIC;
  v_step INTERVAL;
  i INT;
BEGIN
  SELECT sale_price INTO v_sale_price FROM sales WHERE id = p_sale_id;
  IF v_sale_price IS NULL THEN
    RAISE EXCEPTION 'Sale not found';
  END IF;

  DELETE FROM payment_schedules WHERE sale_id = p_sale_id;

  v_remaining := v_sale_price - COALESCE(p_down_payment, 0);
  IF v_remaining < 0 THEN
    RAISE EXCEPTION 'Down payment cannot exceed sale price';
  END IF;

  v_step := CASE p_frequency
    WHEN 'monthly'   THEN INTERVAL '1 month'
    WHEN 'quarterly' THEN INTERVAL '3 months'
    WHEN 'biannual'  THEN INTERVAL '6 months'
    WHEN 'annual'    THEN INTERVAL '1 year'
    ELSE INTERVAL '1 month'
  END;

  -- Optional down payment as installment 0 (already due today)
  IF COALESCE(p_down_payment, 0) > 0 THEN
    INSERT INTO payment_schedules (sale_id, installment_number, due_date, amount)
    VALUES (p_sale_id, 0, p_start_date, p_down_payment);
  END IF;

  v_per_installment := ROUND(v_remaining / p_num_installments, 2);

  FOR i IN 1..p_num_installments LOOP
    INSERT INTO payment_schedules (sale_id, installment_number, due_date, amount)
    VALUES (
      p_sale_id,
      i,
      (p_start_date + (v_step * i))::DATE,
      CASE WHEN i = p_num_installments
           THEN v_remaining - (v_per_installment * (p_num_installments - 1))
           ELSE v_per_installment END
    );
  END LOOP;

  RETURN QUERY SELECT * FROM payment_schedules WHERE sale_id = p_sale_id ORDER BY installment_number;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Allocate a payment to oldest unpaid installments (FIFO).
-- Returns total amount allocated.
CREATE OR REPLACE FUNCTION allocate_payment_to_schedule(p_payment_id UUID)
RETURNS NUMERIC AS $$
DECLARE
  v_sale_id UUID;
  v_amount NUMERIC;
  v_remaining NUMERIC;
  v_installment RECORD;
  v_apply NUMERIC;
BEGIN
  SELECT sale_id, amount INTO v_sale_id, v_amount
  FROM payments WHERE id = p_payment_id;

  IF v_sale_id IS NULL THEN RETURN 0; END IF;

  v_remaining := v_amount;

  FOR v_installment IN
    SELECT * FROM payment_schedules
    WHERE sale_id = v_sale_id AND status <> 'paid'
    ORDER BY installment_number ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;

    v_apply := LEAST(v_remaining, v_installment.amount - v_installment.paid_amount);

    UPDATE payment_schedules
    SET paid_amount = paid_amount + v_apply,
        status = CASE
          WHEN paid_amount + v_apply >= amount THEN 'paid'
          WHEN paid_amount + v_apply > 0 THEN 'partial'
          ELSE status
        END
    WHERE id = v_installment.id;

    v_remaining := v_remaining - v_apply;
  END LOOP;

  RETURN v_amount - v_remaining;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger: auto-allocate on payment insert
CREATE OR REPLACE FUNCTION trg_allocate_payment() RETURNS TRIGGER AS $$
BEGIN
  PERFORM allocate_payment_to_schedule(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS payments_allocate_schedule ON payments;
CREATE TRIGGER payments_allocate_schedule
  AFTER INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION trg_allocate_payment();

-- Mark overdue installments
CREATE OR REPLACE FUNCTION mark_overdue_installments() RETURNS INT AS $$
DECLARE v_count INT;
BEGIN
  UPDATE payment_schedules
  SET status = 'overdue'
  WHERE status IN ('pending','partial')
    AND due_date < CURRENT_DATE;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Schedule daily overdue check
SELECT cron.schedule('mark-overdue-installments', '0 1 * * *', $$SELECT mark_overdue_installments()$$);
