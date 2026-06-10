-- ============================================================
-- 018 — Reversal / refund ledger (CTO condition #5)
-- Corrections are NEW signed entries, never deletes. A reversal/refund
-- is a negative-amount payments row linked to the original. Because the
-- whole app sums payments.amount, every balance becomes NET automatically.
-- Idempotent.
-- ============================================================

ALTER TABLE payments ADD COLUMN IF NOT EXISTS entry_type TEXT NOT NULL DEFAULT 'payment';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reverses_payment_id UUID REFERENCES payments(id);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reason TEXT;

DO $$ BEGIN
  ALTER TABLE payments ADD CONSTRAINT payments_entry_type_chk
    CHECK (entry_type IN ('payment','reversal','refund'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Replace "amount > 0" with sign-by-type: payments positive, adjustments negative
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_amount_positive;
DO $$ BEGIN
  ALTER TABLE payments ADD CONSTRAINT payments_amount_signed CHECK (
    (entry_type = 'payment' AND amount > 0) OR
    (entry_type IN ('reversal','refund') AND amount < 0)
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_payments_reverses ON payments(reverses_payment_id);

-- ── Overpayment guard + admin-only adjustments ──────────────
CREATE OR REPLACE FUNCTION enforce_no_overpayment()
RETURNS TRIGGER AS $$
DECLARE
  v_sale_price NUMERIC;
  v_net_paid NUMERIC;
BEGIN
  -- Reversals/refunds: admin-only, and never subject to the overpayment check
  IF NEW.entry_type <> 'payment' THEN
    IF get_my_role() IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Only admins may record reversals or refunds.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.sale_id IS NULL THEN RETURN NEW; END IF;

  SELECT sale_price INTO v_sale_price FROM sales WHERE id = NEW.sale_id;
  IF v_sale_price IS NULL THEN RETURN NEW; END IF;

  -- Net of all prior signed entries on this sale
  SELECT COALESCE(SUM(amount), 0) INTO v_net_paid FROM payments WHERE sale_id = NEW.sale_id;

  IF v_net_paid + NEW.amount > v_sale_price THEN
    RAISE EXCEPTION
      'Payment of % would exceed the outstanding balance. Sale price %, already paid %, remaining %.',
      NEW.amount, v_sale_price, v_net_paid, (v_sale_price - v_net_paid)
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

-- ── Allocation: FIFO for payments, LIFO de-allocation for adjustments ──
CREATE OR REPLACE FUNCTION allocate_payment_to_schedule(p_payment_id UUID)
RETURNS NUMERIC AS $$
DECLARE
  v_sale_id UUID;
  v_amount NUMERIC;
  v_remaining NUMERIC;
  v_installment RECORD;
  v_apply NUMERIC;
BEGIN
  SELECT sale_id, amount INTO v_sale_id, v_amount FROM payments WHERE id = p_payment_id;
  IF v_sale_id IS NULL THEN RETURN 0; END IF;

  IF v_amount >= 0 THEN
    -- Money in: fill oldest unpaid installments first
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
            ELSE status END
      WHERE id = v_installment.id;
      v_remaining := v_remaining - v_apply;
    END LOOP;
    RETURN v_amount - v_remaining;
  ELSE
    -- Money out (reversal/refund): unwind most-recently-filled installments first
    v_remaining := -v_amount;
    FOR v_installment IN
      SELECT * FROM payment_schedules
      WHERE sale_id = v_sale_id AND paid_amount > 0
      ORDER BY installment_number DESC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_apply := LEAST(v_remaining, v_installment.paid_amount);
      UPDATE payment_schedules
      SET paid_amount = paid_amount - v_apply,
          status = CASE
            WHEN paid_amount - v_apply <= 0 THEN 'pending'
            WHEN paid_amount - v_apply < amount THEN 'partial'
            ELSE 'paid' END
      WHERE id = v_installment.id;
      v_remaining := v_remaining - v_apply;
    END LOOP;
    RETURN v_amount + v_remaining;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── RPC: record a reversal or refund of an existing payment ──
CREATE OR REPLACE FUNCTION record_reversal(
  p_payment_id UUID,
  p_type TEXT,            -- 'reversal' | 'refund'
  p_reason TEXT
) RETURNS UUID AS $$
DECLARE
  v_orig payments%ROWTYPE;
  v_new_id UUID;
BEGIN
  IF get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins may record reversals or refunds.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_type NOT IN ('reversal','refund') THEN
    RAISE EXCEPTION 'Type must be reversal or refund.';
  END IF;

  SELECT * INTO v_orig FROM payments WHERE id = p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found.'; END IF;
  IF v_orig.entry_type <> 'payment' THEN
    RAISE EXCEPTION 'Only an original payment can be reversed or refunded.';
  END IF;
  IF EXISTS (SELECT 1 FROM payments WHERE reverses_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'This payment has already been reversed or refunded.';
  END IF;

  INSERT INTO payments (sale_id, invoice_id, amount, payment_date, payment_method,
                        reference_number, entry_type, reverses_payment_id, reason)
  VALUES (v_orig.sale_id, v_orig.invoice_id, -v_orig.amount, CURRENT_DATE, 'adjustment',
          NULL, p_type, p_payment_id, p_reason)
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp;
