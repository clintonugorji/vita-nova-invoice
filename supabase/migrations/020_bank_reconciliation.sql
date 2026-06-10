-- ============================================================
-- 020 — Bank reconciliation (CTO condition #7)
-- Import bank statement lines and match them to recorded payments,
-- so "recorded received" is tied to "actually landed in the bank".
-- Reconciliation state lives ONLY on the bank line (matched_payment_id);
-- payments rows are never modified, so period locks stay intact.
-- Idempotent.
-- ============================================================

CREATE TABLE IF NOT EXISTS bank_statement_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_date DATE NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),   -- credits (money in) only
  description TEXT,
  reference TEXT,
  bank_name TEXT,
  status TEXT NOT NULL DEFAULT 'unmatched' CHECK (status IN ('unmatched','matched','ignored')),
  matched_payment_id UUID REFERENCES payments(id) ON DELETE RESTRICT,
  ignore_reason TEXT,
  imported_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  import_hash TEXT,
  CONSTRAINT bank_lines_status_consistent
    CHECK ((status = 'matched') = (matched_payment_id IS NOT NULL))
);

-- dedupe hash computed by trigger so re-importing the same statement is harmless
-- (a GENERATED column can't be used: date::text is not immutable)
CREATE OR REPLACE FUNCTION set_bank_line_hash()
RETURNS TRIGGER AS $$
BEGIN
  NEW.import_hash := md5(
    to_char(NEW.statement_date, 'YYYY-MM-DD') || '|' || NEW.amount::text || '|' ||
    coalesce(NEW.reference,'') || '|' || coalesce(NEW.description,'')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS bank_lines_set_hash ON bank_statement_lines;
CREATE TRIGGER bank_lines_set_hash
  BEFORE INSERT ON bank_statement_lines
  FOR EACH ROW EXECUTE FUNCTION set_bank_line_hash();

CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_lines_dedupe ON bank_statement_lines(import_hash);
-- one bank line per payment (a payment can't clear twice)
CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_lines_payment_unique
  ON bank_statement_lines(matched_payment_id) WHERE matched_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bank_lines_status ON bank_statement_lines(status, statement_date DESC);

ALTER TABLE bank_statement_lines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bank_lines_select ON bank_statement_lines;
CREATE POLICY bank_lines_select ON bank_statement_lines
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

-- import is admin-only; match/unmatch/ignore go through the RPCs below
DROP POLICY IF EXISTS bank_lines_insert ON bank_statement_lines;
CREATE POLICY bank_lines_insert ON bank_statement_lines
  FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

-- admins may delete bad imports, but never a matched line
DROP POLICY IF EXISTS bank_lines_delete ON bank_statement_lines;
CREATE POLICY bank_lines_delete ON bank_statement_lines
  FOR DELETE TO authenticated USING (get_my_role() = 'admin' AND status <> 'matched');

-- ── RPCs ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION match_bank_line(p_line_id UUID, p_payment_id UUID)
RETURNS VOID AS $$
DECLARE
  v_line bank_statement_lines%ROWTYPE;
  v_pay  payments%ROWTYPE;
BEGIN
  IF get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins may reconcile bank lines.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_line FROM bank_statement_lines WHERE id = p_line_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank line not found.'; END IF;
  IF v_line.status <> 'unmatched' THEN
    RAISE EXCEPTION 'This bank line is already %.', v_line.status;
  END IF;
  SELECT * INTO v_pay FROM payments WHERE id = p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found.'; END IF;
  IF v_pay.amount <> v_line.amount THEN
    RAISE EXCEPTION 'Amount mismatch: bank line is %, payment is %. Amounts must match exactly.',
      v_line.amount, v_pay.amount;
  END IF;
  IF EXISTS (SELECT 1 FROM bank_statement_lines WHERE matched_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'This payment is already reconciled against another bank line.';
  END IF;
  UPDATE bank_statement_lines
  SET status = 'matched', matched_payment_id = p_payment_id, ignore_reason = NULL
  WHERE id = p_line_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION unmatch_bank_line(p_line_id UUID)
RETURNS VOID AS $$
BEGIN
  IF get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins may reconcile bank lines.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE bank_statement_lines
  SET status = 'unmatched', matched_payment_id = NULL
  WHERE id = p_line_id AND status = 'matched';
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank line not found or not matched.'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION ignore_bank_line(p_line_id UUID, p_reason TEXT)
RETURNS VOID AS $$
BEGIN
  IF get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins may reconcile bank lines.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'A reason is required to ignore a bank line.';
  END IF;
  UPDATE bank_statement_lines
  SET status = 'ignored', ignore_reason = trim(p_reason)
  WHERE id = p_line_id AND status = 'unmatched';
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank line not found or not unmatched.'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION match_bank_line(UUID, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION unmatch_bank_line(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ignore_bank_line(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION match_bank_line(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION unmatch_bank_line(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION ignore_bank_line(UUID, TEXT) TO authenticated;

-- audit trail (table has a UUID id, so the generic trigger applies)
DROP TRIGGER IF EXISTS audit_bank_statement_lines ON bank_statement_lines;
CREATE TRIGGER audit_bank_statement_lines
  AFTER INSERT OR UPDATE OR DELETE ON bank_statement_lines
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
