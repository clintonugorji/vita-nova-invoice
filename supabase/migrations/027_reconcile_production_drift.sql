-- ============================================================
-- 027 — RECONCILE PRODUCTION DRIFT
--
-- Purpose: this repository could not reproduce the live database.
-- Four migrations were applied to production whose SQL was never
-- committed, plus one column with no committed DDL at all. Replaying
-- 001-026 on a fresh database therefore produced a schema that was
-- MISSING THREE SECURITY CONTROLS and one correctness fix.
--
-- Every statement below was reconstructed by reading the live
-- catalogs of project byqkuyvnuxmgtnkiqzzf on 2026-10-06
-- (pg_get_functiondef / pg_get_triggerdef / pg_constraint /
-- information_schema / aclexplode). Nothing here is inferred.
--
-- This file is a NO-OP against current production — it asserts the
-- state production already has. Its value is that a rebuild from
-- this repository now lands on the same schema.
--
-- Reconstructs, in production's own migration-history order:
--   20260609233727  critical_revoke_public_execute       -> section 4
--   20260820082928  prevent_profile_role_escalation      -> section 2
--   20260823154204  prevent_invoice_undraft              -> section 3
--   20260825191355  fix_invoice_atomic_item_ordering     -> section 5
--   (no history entry)  invoices.public_token            -> section 1
--
-- Idempotent. Contains no tenancy / organizations changes.
-- ============================================================


-- ────────────────────────────────────────────────────────────
-- 1 — invoices.public_token
--
-- Exists in production but no committed migration creates it.
-- 011_receipt_public_token.sql's own first line says it "mirrors
-- invoices.public_token", referencing a column whose DDL was lost;
-- 016 mentions it only in a comment. Verified production shape:
--   data_type = text, is_nullable = YES, column_default = NULL
--   constraint invoices_public_token_key UNIQUE (public_token)
-- No default and no generator are reproduced because production has
-- none — the token is supplied by the application.
--
-- NOTE: receipts.public_token is UUID while this is TEXT. That
-- inconsistency is reproduced deliberately, not corrected, because
-- this migration's only job is to match production.
-- ────────────────────────────────────────────────────────────
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS public_token TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'invoices_public_token_key'
      AND conrelid = 'public.invoices'::regclass
  ) THEN
    ALTER TABLE invoices
      ADD CONSTRAINT invoices_public_token_key UNIQUE (public_token);
  END IF;
END
$$;


-- ────────────────────────────────────────────────────────────
-- 2 — prevent_profile_role_escalation  (history 20260820082928)
--
-- Without this, any authenticated user can self-assign role='admin'
-- by updating their own profiles row, because profiles_update RLS
-- permits a user to update their own row and nothing constrains the
-- role column. This is a privilege-escalation hole, and it is one of
-- the controls a rebuild from this repo was silently dropping.
--
-- Body and trigger definition copied verbatim from production.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION enforce_profiles_role_protection()
RETURNS TRIGGER AS $$
BEGIN
  -- /api/users and /api/users/[id] write via the service-role client
  -- (src/lib/supabase/server.ts: createAdminClient), which Postgres runs
  -- as the service_role database role. Exempt it entirely.
  IF current_user = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IS DISTINCT FROM 'staff' THEN
      RAISE EXCEPTION 'New profiles must be created with role = staff.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only admins may change roles.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_enforce_profiles_role_protection ON profiles;
CREATE TRIGGER trg_enforce_profiles_role_protection
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION enforce_profiles_role_protection();


-- ────────────────────────────────────────────────────────────
-- 3 — prevent_invoice_undraft  (history 20260823154204)
--
-- 016_immutability_softdelete.sql freezes an invoice's money-bearing
-- fields once it leaves 'draft', but deliberately leaves `status`
-- editable. That left a bypass: a non-admin could move an issued
-- invoice back to 'draft', edit the amounts, and re-issue it. This
-- closes it by restricting the un-draft transition to admins.
--
-- Body and trigger definition copied verbatim from production.
-- Depends on get_my_role() (created in 001).
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION enforce_invoice_no_undraft()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'draft' AND OLD.status IS DISTINCT FROM 'draft' THEN
    IF get_my_role() IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Only admins may revert an issued invoice back to draft.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS invoices_no_undraft ON invoices;
CREATE TRIGGER invoices_no_undraft
  BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION enforce_invoice_no_undraft();


-- ────────────────────────────────────────────────────────────
-- 4 — critical_revoke_public_execute  (history 20260609233727)
--
-- THE SUBTLE ONE. 012 revokes these functions FROM anon, and 012's
-- own comment states the intent is to "drop anon". But in PostgreSQL
-- a privilege held by PUBLIC applies to every role, and REVOKE ... FROM
-- anon does not remove a PUBLIC grant. Functions are created with
-- EXECUTE granted to PUBLIC by default, so after 012 the anon role
-- could STILL execute all five of these via PUBLIC. Production was
-- hotfixed 50 seconds after 012 was applied — that hotfix is this
-- section, and its SQL was never committed.
--
-- Consequence of the omission: a database rebuilt from 001-026 leaves
-- generate_payment_schedule — which DELETEs and rewrites a sale's
-- entire payment schedule — reachable by unauthenticated callers.
--
-- Scope is exactly the five SECURITY DEFINER functions where the
-- committed migrations revoke anon but never PUBLIC. Verified against
-- production: all five show EXECUTE for postgres/service_role
-- (+ authenticated on the first two) and no PUBLIC entry.
-- The other seven SECURITY DEFINER functions already have PUBLIC
-- revoked by 020/021/022 and are intentionally not repeated here.
-- ────────────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION
  generate_payment_schedule(uuid, integer, text, date, numeric) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION allocate_payment_to_schedule(uuid)   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION mark_overdue_invoices()              FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION mark_overdue_installments()          FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION queue_installment_reminders()        FROM PUBLIC;

-- Re-assert the grants production actually holds, so the end state is
-- explicit rather than dependent on what the REVOKEs above happened to
-- leave behind. These two are called by SaleForm and the payment
-- trigger and must stay available to authenticated.
GRANT EXECUTE ON FUNCTION
  generate_payment_schedule(uuid, integer, text, date, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION allocate_payment_to_schedule(uuid)    TO authenticated;


-- ────────────────────────────────────────────────────────────
-- 5 — fix_invoice_atomic_item_ordering  (history 20260825191355)
--
-- 006 writes the invoice row first, then replaces invoice_items.
-- Once 016's invoices_immutable trigger exists, that order breaks the
-- un-draft path: the UPDATE fires the immutability check while the
-- OLD item rows are still present, so reverting an invoice to draft
-- and changing its items fails. Production's version branches — on an
-- un-draft it updates the invoice first, otherwise it replaces the
-- items first.
--
-- 006_atomic_invoice_update.sql has been corrected in the same commit
-- as this file, so a fresh replay no longer regresses. This section is
-- a deliberate belt-and-braces re-assertion: it makes 027 sufficient
-- on its own to bring any 001-026 database to the production
-- definition. The two definitions are byte-identical in behaviour; if
-- you later prefer a single source of truth, this section is the one
-- to delete, not 006.
--
-- Body copied verbatim from production.
-- ────────────────────────────────────────────────────────────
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
