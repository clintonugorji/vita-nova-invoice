-- ============================================================
-- 101 — SaaS Phase 2: org_id on every tenant table + RLS v2
-- (STAGING ONLY for now). Every row belongs to one organization;
-- every policy filters on it; document numbering, period close and
-- reconciliation become per-org. Also fixes the auth_rls_initplan
-- advisor warnings by wrapping auth/tenancy calls in (SELECT ...).
-- Idempotent. Assumes 100_organizations_core ran first.
-- ============================================================

-- ── 1. org_id columns (backfilled to tenant #1, then NOT NULL) ──
DO $$
DECLARE
  v_org UUID;
  t TEXT;
BEGIN
  SELECT id INTO v_org FROM organizations WHERE slug = 'vita-nova';
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Run 100_organizations_core first (vita-nova org missing).';
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'clients','properties','sales','payments','invoices','invoice_items',
    'receipts','email_history','whatsapp_messages','payment_schedules',
    'installment_reminders','bank_statement_lines'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id)', t);
    EXECUTE format('UPDATE %I SET org_id = %L WHERE org_id IS NULL', t, v_org);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN org_id SET NOT NULL', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_org ON %I(org_id)', t, t);
  END LOOP;
END $$;

-- audit_log keeps history for deleted orgs → nullable, no FK cascade
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS org_id UUID;
CREATE INDEX IF NOT EXISTS idx_audit_log_org ON audit_log(org_id);

-- accounting_periods: month is closed PER ORG now
DO $$
DECLARE v_org UUID;
BEGIN
  SELECT id INTO v_org FROM organizations WHERE slug = 'vita-nova';
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'accounting_periods' AND column_name = 'org_id'
  ) THEN
    ALTER TABLE accounting_periods ADD COLUMN org_id UUID REFERENCES organizations(id);
    UPDATE accounting_periods SET org_id = v_org WHERE org_id IS NULL;
    ALTER TABLE accounting_periods ALTER COLUMN org_id SET NOT NULL;
    ALTER TABLE accounting_periods DROP CONSTRAINT accounting_periods_pkey;
    ALTER TABLE accounting_periods ADD PRIMARY KEY (org_id, period_month);
  END IF;
END $$;

-- ── 2. Auto-stamp org_id on insert (app code stays unchanged) ──
CREATE OR REPLACE FUNCTION set_org_id()
RETURNS TRIGGER AS $$
BEGIN
  NEW.org_id := COALESCE(NEW.org_id, current_org_id());
  IF NEW.org_id IS NULL THEN
    RAISE EXCEPTION 'No organization in context; cannot create this record.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'clients','properties','sales','payments','invoices','invoice_items',
    'receipts','email_history','whatsapp_messages','payment_schedules',
    'installment_reminders','bank_statement_lines'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_org_%1$s ON %1$I', t);
    EXECUTE format(
      'CREATE TRIGGER set_org_%1$s BEFORE INSERT ON %1$I
         FOR EACH ROW EXECUTE FUNCTION set_org_id()', t);
  END LOOP;
END $$;

-- children inherit the parent's org even when created by definer RPCs
CREATE OR REPLACE FUNCTION set_org_from_invoice()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.org_id IS NULL THEN
    SELECT org_id INTO NEW.org_id FROM invoices WHERE id = NEW.invoice_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS set_org_invoice_items_parent ON invoice_items;
CREATE TRIGGER set_org_invoice_items_parent BEFORE INSERT ON invoice_items
  FOR EACH ROW EXECUTE FUNCTION set_org_from_invoice();
-- runs after set_org_invoice_items alphabetically? No — trigger order is
-- alphabetical; set_org_from_invoice must win, so drop the generic one here.
DROP TRIGGER IF EXISTS set_org_invoice_items ON invoice_items;

CREATE OR REPLACE FUNCTION set_org_from_sale()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.org_id IS NULL AND NEW.sale_id IS NOT NULL THEN
    SELECT org_id INTO NEW.org_id FROM sales WHERE id = NEW.sale_id;
  END IF;
  NEW.org_id := COALESCE(NEW.org_id, current_org_id());
  IF NEW.org_id IS NULL THEN
    RAISE EXCEPTION 'No organization in context; cannot create this record.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- payments/schedules/reminders created by definer RPCs derive org via sale
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['payments','payment_schedules','installment_reminders'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_org_%1$s ON %1$I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS set_org_%1$s_parent ON %1$I', t);
    EXECUTE format(
      'CREATE TRIGGER set_org_%1$s_parent BEFORE INSERT ON %1$I
         FOR EACH ROW EXECUTE FUNCTION set_org_from_sale()', t);
  END LOOP;
END $$;

-- receipts derive org from their payment
CREATE OR REPLACE FUNCTION set_org_from_payment()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.org_id IS NULL THEN
    SELECT org_id INTO NEW.org_id FROM payments WHERE id = NEW.payment_id;
  END IF;
  NEW.org_id := COALESCE(NEW.org_id, current_org_id());
  IF NEW.org_id IS NULL THEN
    RAISE EXCEPTION 'No organization in context; cannot create this record.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS set_org_receipts ON receipts;
DROP TRIGGER IF EXISTS set_org_receipts_parent ON receipts;
CREATE TRIGGER set_org_receipts_parent BEFORE INSERT ON receipts
  FOR EACH ROW EXECUTE FUNCTION set_org_from_payment();

-- audit rows record the org of the changed row when it has one
CREATE OR REPLACE FUNCTION audit_row_change()
RETURNS TRIGGER AS $$
DECLARE
  v_actor UUID;
  v_org   UUID;
BEGIN
  BEGIN
    v_actor := auth.uid();
  EXCEPTION WHEN OTHERS THEN
    v_actor := NULL;
  END;

  IF TG_OP = 'INSERT' THEN
    v_org := (to_jsonb(NEW)->>'org_id')::UUID;
    INSERT INTO audit_log(table_name, row_id, operation, actor, new_data, org_id)
    VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', v_actor, to_jsonb(NEW), v_org);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    v_org := (to_jsonb(NEW)->>'org_id')::UUID;
    INSERT INTO audit_log(table_name, row_id, operation, actor, old_data, new_data, org_id)
    VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', v_actor, to_jsonb(OLD), to_jsonb(NEW), v_org);
    RETURN NEW;
  ELSE
    v_org := (to_jsonb(OLD)->>'org_id')::UUID;
    INSERT INTO audit_log(table_name, row_id, operation, actor, old_data, org_id)
    VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', v_actor, to_jsonb(OLD), v_org);
    RETURN OLD;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 3. Per-org document numbering ───────────────────────────
-- Numbers restart per tenant per year, with the org's own prefix.
CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS TRIGGER AS $$
DECLARE v_prefix TEXT;
BEGIN
  SELECT invoice_prefix INTO v_prefix FROM organizations WHERE id = NEW.org_id;
  NEW.invoice_number := COALESCE(v_prefix, 'INV') || '-' || to_char(NOW(), 'YYYY') || '-' ||
    LPAD(next_org_number(NEW.org_id, 'invoice')::TEXT, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION generate_receipt_number()
RETURNS TRIGGER AS $$
DECLARE v_prefix TEXT;
BEGIN
  SELECT receipt_prefix INTO v_prefix FROM organizations WHERE id = NEW.org_id;
  NEW.receipt_number := COALESCE(v_prefix, 'RCP') || '-' || to_char(NOW(), 'YYYY') || '-' ||
    LPAD(next_org_number(NEW.org_id, 'receipt')::TEXT, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- uniqueness is now per org, not global
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_invoice_number_key;
ALTER TABLE receipts DROP CONSTRAINT IF EXISTS receipts_receipt_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_org_number ON invoices(org_id, invoice_number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_org_number ON receipts(org_id, receipt_number);

-- number triggers must fire AFTER org is stamped: rename to sort last
DROP TRIGGER IF EXISTS set_invoice_number ON invoices;
DROP TRIGGER IF EXISTS zz_set_invoice_number ON invoices;
CREATE TRIGGER zz_set_invoice_number BEFORE INSERT ON invoices
  FOR EACH ROW EXECUTE FUNCTION generate_invoice_number();
DROP TRIGGER IF EXISTS set_receipt_number ON receipts;
DROP TRIGGER IF EXISTS zz_set_receipt_number ON receipts;
CREATE TRIGGER zz_set_receipt_number BEFORE INSERT ON receipts
  FOR EACH ROW EXECUTE FUNCTION generate_receipt_number();

-- client email uniqueness becomes per-org
DROP INDEX IF EXISTS idx_clients_email_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_org_email_unique
  ON clients(org_id, LOWER(email)) WHERE email IS NOT NULL;

-- estate/plot uniqueness becomes per-org
DROP INDEX IF EXISTS idx_properties_estate_plot_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_properties_org_estate_plot_unique
  ON properties(org_id, estate_name, plot_number) WHERE plot_number IS NOT NULL;

-- ── 4. Org-scope the SECURITY DEFINER functions ─────────────
-- (the advisor flagged these as callable by any signed-in user; the
-- role checks below now also pin them to the caller's own org)

CREATE OR REPLACE FUNCTION is_period_closed(d DATE, p_org UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM accounting_periods
    WHERE org_id = p_org AND period_month = date_trunc('month', d)::date
  );
$$ LANGUAGE sql STABLE SET search_path = public, pg_temp;

DROP FUNCTION IF EXISTS is_period_closed(DATE);

CREATE OR REPLACE FUNCTION close_period(p_month DATE)
RETURNS VOID AS $$
DECLARE v_org UUID;
BEGIN
  IF NOT is_org_admin() THEN
    RAISE EXCEPTION 'Only admins may close accounting periods.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_org := current_org_id();
  INSERT INTO accounting_periods(org_id, period_month, closed_by)
  VALUES (v_org, date_trunc('month', p_month)::date, auth.uid())
  ON CONFLICT (org_id, period_month) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION reopen_period(p_month DATE)
RETURNS VOID AS $$
BEGIN
  IF NOT is_org_admin() THEN
    RAISE EXCEPTION 'Only admins may reopen accounting periods.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM accounting_periods
  WHERE org_id = current_org_id() AND period_month = date_trunc('month', p_month)::date;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- period-lock triggers read the row's own org
CREATE OR REPLACE FUNCTION enforce_period_lock_payments()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF is_period_closed(OLD.payment_date, OLD.org_id) THEN
      RAISE EXCEPTION 'Period % is closed; this payment cannot be deleted.', to_char(OLD.payment_date, 'YYYY-MM')
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF is_period_closed(NEW.payment_date, NEW.org_id)
     OR (TG_OP = 'UPDATE' AND is_period_closed(OLD.payment_date, OLD.org_id)) THEN
    RAISE EXCEPTION 'Accounting period % is closed; record the entry in the current period instead.',
      to_char(NEW.payment_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION enforce_period_lock_invoices()
RETURNS TRIGGER AS $$
BEGIN
  IF is_period_closed(NEW.invoice_date, NEW.org_id) THEN
    RAISE EXCEPTION 'Accounting period % is closed; cannot create an invoice dated in it.',
      to_char(NEW.invoice_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION enforce_period_lock_sales()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF is_period_closed(NEW.purchase_date, NEW.org_id) THEN
      RAISE EXCEPTION 'Accounting period % is closed; cannot create a sale dated in it.',
        to_char(NEW.purchase_date, 'YYYY-MM') USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF is_period_closed(OLD.purchase_date, OLD.org_id) AND (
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

-- period-lock triggers must fire AFTER org stamping too
DROP TRIGGER IF EXISTS payments_period_lock ON payments;
CREATE TRIGGER zz_payments_period_lock
  BEFORE INSERT OR UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION enforce_period_lock_payments();
DROP TRIGGER IF EXISTS invoices_period_lock ON invoices;
CREATE TRIGGER zz_invoices_period_lock
  BEFORE INSERT ON invoices
  FOR EACH ROW EXECUTE FUNCTION enforce_period_lock_invoices();
DROP TRIGGER IF EXISTS sales_period_lock ON sales;
CREATE TRIGGER zz_sales_period_lock
  BEFORE INSERT OR UPDATE ON sales
  FOR EACH ROW EXECUTE FUNCTION enforce_period_lock_sales();

-- schedule generation: only against a sale in the caller's org
CREATE OR REPLACE FUNCTION generate_payment_schedule(
  p_sale_id UUID,
  p_num_installments INT,
  p_frequency TEXT,
  p_start_date DATE,
  p_down_payment NUMERIC DEFAULT 0
) RETURNS SETOF payment_schedules AS $$
DECLARE
  v_sale_price NUMERIC;
  v_sale_org UUID;
  v_remaining NUMERIC;
  v_per_installment NUMERIC;
  v_step INTERVAL;
  i INT;
BEGIN
  SELECT sale_price, org_id INTO v_sale_price, v_sale_org FROM sales WHERE id = p_sale_id;
  IF v_sale_price IS NULL THEN
    RAISE EXCEPTION 'Sale not found';
  END IF;
  IF v_sale_org IS DISTINCT FROM current_org_id() THEN
    RAISE EXCEPTION 'Sale not found';  -- other tenants'' sales are invisible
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- allocation: refuse payments outside the caller's org unless invoked
-- from a system context (the AFTER INSERT trigger under service role)
CREATE OR REPLACE FUNCTION allocate_payment_to_schedule(p_payment_id UUID)
RETURNS NUMERIC AS $$
DECLARE
  v_sale_id UUID;
  v_amount NUMERIC;
  v_org UUID;
  v_remaining NUMERIC;
  v_installment RECORD;
  v_apply NUMERIC;
BEGIN
  SELECT sale_id, amount, org_id INTO v_sale_id, v_amount, v_org FROM payments WHERE id = p_payment_id;
  IF v_sale_id IS NULL THEN RETURN 0; END IF;
  IF auth.uid() IS NOT NULL AND v_org IS DISTINCT FROM current_org_id() THEN
    RETURN 0;  -- cross-tenant call: behave as if the payment doesn't exist
  END IF;

  IF v_amount >= 0 THEN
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

-- reconciliation RPCs: line and payment must both be in the caller's org
CREATE OR REPLACE FUNCTION match_bank_line(p_line_id UUID, p_payment_id UUID)
RETURNS VOID AS $$
DECLARE
  v_line bank_statement_lines%ROWTYPE;
  v_pay  payments%ROWTYPE;
BEGIN
  IF NOT is_org_admin() THEN
    RAISE EXCEPTION 'Only admins may reconcile bank lines.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_line FROM bank_statement_lines
  WHERE id = p_line_id AND org_id = current_org_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank line not found.'; END IF;
  IF v_line.status <> 'unmatched' THEN
    RAISE EXCEPTION 'This bank line is already %.', v_line.status;
  END IF;
  SELECT * INTO v_pay FROM payments
  WHERE id = p_payment_id AND org_id = current_org_id();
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
  IF NOT is_org_admin() THEN
    RAISE EXCEPTION 'Only admins may reconcile bank lines.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE bank_statement_lines
  SET status = 'unmatched', matched_payment_id = NULL
  WHERE id = p_line_id AND org_id = current_org_id() AND status = 'matched';
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank line not found or not matched.'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION ignore_bank_line(p_line_id UUID, p_reason TEXT)
RETURNS VOID AS $$
BEGIN
  IF NOT is_org_admin() THEN
    RAISE EXCEPTION 'Only admins may reconcile bank lines.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'A reason is required to ignore a bank line.';
  END IF;
  UPDATE bank_statement_lines
  SET status = 'ignored', ignore_reason = trim(p_reason)
  WHERE id = p_line_id AND org_id = current_org_id() AND status = 'unmatched';
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank line not found or not unmatched.'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- reversals: only within the caller's org
CREATE OR REPLACE FUNCTION record_reversal(
  p_payment_id UUID,
  p_type TEXT,
  p_reason TEXT
) RETURNS UUID AS $$
DECLARE
  v_orig payments%ROWTYPE;
  v_new_id UUID;
BEGIN
  IF NOT is_org_admin() THEN
    RAISE EXCEPTION 'Only admins may record reversals or refunds.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_type NOT IN ('reversal','refund') THEN
    RAISE EXCEPTION 'Type must be reversal or refund.';
  END IF;

  SELECT * INTO v_orig FROM payments
  WHERE id = p_payment_id AND org_id = current_org_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found.'; END IF;
  IF v_orig.entry_type <> 'payment' THEN
    RAISE EXCEPTION 'Only an original payment can be reversed or refunded.';
  END IF;
  IF EXISTS (SELECT 1 FROM payments WHERE reverses_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'This payment has already been reversed or refunded.';
  END IF;

  INSERT INTO payments (sale_id, invoice_id, amount, payment_date, payment_method,
                        reference_number, entry_type, reverses_payment_id, reason, org_id)
  VALUES (v_orig.sale_id, v_orig.invoice_id, -v_orig.amount, CURRENT_DATE, 'adjustment',
          NULL, p_type, p_payment_id, p_reason, v_orig.org_id)
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp;

-- overpayment guard: role check via is_org_admin (owner counts too)
CREATE OR REPLACE FUNCTION enforce_no_overpayment()
RETURNS TRIGGER AS $$
DECLARE
  v_sale_price NUMERIC;
  v_net_paid NUMERIC;
BEGIN
  IF NEW.entry_type <> 'payment' THEN
    IF auth.uid() IS NOT NULL AND NOT is_org_admin() THEN
      RAISE EXCEPTION 'Only admins may record reversals or refunds.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.sale_id IS NULL THEN RETURN NEW; END IF;

  SELECT sale_price INTO v_sale_price FROM sales WHERE id = NEW.sale_id;
  IF v_sale_price IS NULL THEN RETURN NEW; END IF;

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

-- ── 5. RLS v2: every policy scoped to the caller's org ──────
-- Also resolves auth_rls_initplan: helpers are wrapped in (SELECT ...)
-- so they evaluate once per query, not once per row.
DO $$
DECLARE t TEXT; pol RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles','clients','properties','sales','payments','invoices',
    'invoice_items','receipts','email_history','whatsapp_messages',
    'payment_schedules','installment_reminders','bank_statement_lines',
    'accounting_periods','audit_log'
  ] LOOP
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON %I', pol.policyname, t);
    END LOOP;
  END LOOP;
END $$;

-- profiles: self, plus admins of the same org
CREATE POLICY profiles_select ON profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid())
         OR (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin())));
CREATE POLICY profiles_insert ON profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid())
              OR (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin())));
CREATE POLICY profiles_update ON profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())
         OR (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin())));

-- clients / properties / sales / invoices: org members read+write, admins delete
CREATE POLICY clients_select ON clients FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY clients_insert ON clients FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY clients_update ON clients FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY clients_delete ON clients FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

CREATE POLICY properties_select ON properties FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY properties_insert ON properties FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY properties_update ON properties FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY properties_delete ON properties FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

CREATE POLICY sales_select ON sales FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY sales_insert ON sales FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY sales_update ON sales FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY sales_delete ON sales FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

CREATE POLICY invoices_select ON invoices FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY invoices_insert ON invoices FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY invoices_update ON invoices FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY invoices_delete ON invoices FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

-- invoice_items follow their invoice's org
CREATE POLICY invoice_items_select ON invoice_items FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY invoice_items_insert ON invoice_items FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY invoice_items_update ON invoice_items FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY invoice_items_delete ON invoice_items FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()));

-- payments / receipts: members record, admins adjust/delete (audit trail)
CREATE POLICY payments_select ON payments FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY payments_insert ON payments FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY payments_update ON payments FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY payments_delete ON payments FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

CREATE POLICY receipts_select ON receipts FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY receipts_insert ON receipts FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY receipts_update ON receipts FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY receipts_delete ON receipts FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

-- email history / whatsapp log
CREATE POLICY email_history_select ON email_history FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY email_history_insert ON email_history FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY email_history_delete ON email_history FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

CREATE POLICY whatsapp_select ON whatsapp_messages FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY whatsapp_insert ON whatsapp_messages FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()));
CREATE POLICY whatsapp_update ON whatsapp_messages FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY whatsapp_delete ON whatsapp_messages FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

-- schedules / reminders: written by definer RPCs; admin-only direct writes
CREATE POLICY payment_schedules_select ON payment_schedules FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY payment_schedules_insert ON payment_schedules FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY payment_schedules_update ON payment_schedules FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY payment_schedules_delete ON payment_schedules FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

CREATE POLICY reminders_select ON installment_reminders FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY reminders_insert ON installment_reminders FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY reminders_update ON installment_reminders FOR UPDATE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));

-- bank reconciliation
CREATE POLICY bank_lines_select ON bank_statement_lines FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));
CREATE POLICY bank_lines_insert ON bank_statement_lines FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY bank_lines_delete ON bank_statement_lines FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()) AND status <> 'matched');

-- periods + audit trail
CREATE POLICY accounting_periods_select ON accounting_periods FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()));

CREATE POLICY audit_log_select ON audit_log FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
