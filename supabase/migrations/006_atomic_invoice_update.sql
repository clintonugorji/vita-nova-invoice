-- ============================================================
-- 006 — ATOMIC invoice update RPC
-- Run in Supabase → SQL Editor
-- ============================================================

-- Body matches the live production definition (project byqkuyvnuxmgtnkiqzzf,
-- verified 2026-10-06). Production diverged from this file via the
-- uncommitted migration `fix_invoice_atomic_item_ordering` (20260825191355);
-- the original version here wrote the invoice row BEFORE replacing items,
-- which breaks the un-draft path once 016's invoices_immutable trigger
-- exists. Do not revert to the single-pass version.
CREATE OR REPLACE FUNCTION update_invoice_atomic(
  p_invoice_id UUID,
  p_invoice_data JSONB,
  p_items JSONB
)
RETURNS UUID AS $$
DECLARE
  v_item JSONB;
  v_old_status TEXT;
  v_new_status TEXT;
BEGIN
  SELECT status INTO v_old_status FROM invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found: %', p_invoice_id;
  END IF;

  v_new_status := COALESCE(p_invoice_data->>'status', v_old_status);

  -- Un-draft: write the invoice row first, so 016's immutability check
  -- sees the new draft status before the items are swapped.
  IF v_old_status <> 'draft' AND v_new_status = 'draft' THEN
    UPDATE invoices SET
      client_id    = COALESCE((p_invoice_data->>'client_id')::UUID,  client_id),
      sale_id      = NULLIF(p_invoice_data->>'sale_id', '')::UUID,
      invoice_date = COALESCE((p_invoice_data->>'invoice_date')::DATE, invoice_date),
      due_date     = COALESCE((p_invoice_data->>'due_date')::DATE,     due_date),
      vat_rate     = COALESCE((p_invoice_data->>'vat_rate')::NUMERIC,  vat_rate),
      discount     = COALESCE((p_invoice_data->>'discount')::NUMERIC,  discount),
      status       = v_new_status,
      notes        = p_invoice_data->>'notes',
      updated_at   = NOW()
    WHERE id = p_invoice_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice not found: %', p_invoice_id;
    END IF;

    DELETE FROM invoice_items WHERE invoice_id = p_invoice_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      INSERT INTO invoice_items (invoice_id, description, quantity, unit_price)
      VALUES (
        p_invoice_id,
        v_item->>'description',
        (v_item->>'quantity')::NUMERIC,
        (v_item->>'unit_price')::NUMERIC
      );
    END LOOP;
  ELSE
    -- Normal path: replace items first, then write the invoice row.
    DELETE FROM invoice_items WHERE invoice_id = p_invoice_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      INSERT INTO invoice_items (invoice_id, description, quantity, unit_price)
      VALUES (
        p_invoice_id,
        v_item->>'description',
        (v_item->>'quantity')::NUMERIC,
        (v_item->>'unit_price')::NUMERIC
      );
    END LOOP;

    UPDATE invoices SET
      client_id    = COALESCE((p_invoice_data->>'client_id')::UUID,  client_id),
      sale_id      = NULLIF(p_invoice_data->>'sale_id', '')::UUID,
      invoice_date = COALESCE((p_invoice_data->>'invoice_date')::DATE, invoice_date),
      due_date     = COALESCE((p_invoice_data->>'due_date')::DATE,     due_date),
      vat_rate     = COALESCE((p_invoice_data->>'vat_rate')::NUMERIC,  vat_rate),
      discount     = COALESCE((p_invoice_data->>'discount')::NUMERIC,  discount),
      status       = v_new_status,
      notes        = p_invoice_data->>'notes',
      updated_at   = NOW()
    WHERE id = p_invoice_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice not found: %', p_invoice_id;
    END IF;
  END IF;

  RETURN p_invoice_id;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp;

-- ============================================================
-- 006b — Mark invoice paid RPC (records payment + receipt)
-- ============================================================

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
BEGIN
  SELECT * INTO v_invoice FROM invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  -- Insert payment (sale_id OR invoice_id; new schema allows either)
  INSERT INTO payments (sale_id, invoice_id, amount, payment_date, payment_method, reference_number)
  VALUES (v_invoice.sale_id, p_invoice_id, p_amount, p_payment_date, p_payment_method, p_reference)
  RETURNING id INTO v_payment_id;

  -- Auto-create receipt
  INSERT INTO receipts (payment_id, client_id)
  VALUES (v_payment_id, v_invoice.client_id);

  -- Update invoice status
  UPDATE invoices SET status = 'paid', updated_at = NOW() WHERE id = p_invoice_id;

  RETURN v_payment_id;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;
