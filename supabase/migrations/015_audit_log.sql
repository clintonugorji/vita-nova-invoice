-- ============================================================
-- 015 — Append-only AUDIT LOG (CTO blocker #2)
-- Immutable record of who changed which financial/PII row, when,
-- and the before/after values. Nobody (not even admins) can edit
-- or delete audit rows; only the SECURITY DEFINER trigger writes.
-- Idempotent.
-- ============================================================

CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name  TEXT        NOT NULL,
  row_id      UUID,
  operation   TEXT        NOT NULL CHECK (operation IN ('INSERT','UPDATE','DELETE')),
  actor       UUID,                          -- auth.uid(); NULL = system/cron
  old_data    JSONB,
  new_data    JSONB,
  at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_table_row ON audit_log(table_name, row_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_at        ON audit_log(at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor     ON audit_log(actor);

-- Generic capture trigger. SECURITY DEFINER so it can write to the
-- locked-down audit_log regardless of the acting role.
CREATE OR REPLACE FUNCTION audit_row_change()
RETURNS TRIGGER AS $$
DECLARE
  v_actor UUID;
BEGIN
  BEGIN
    v_actor := auth.uid();          -- NULL for service-role / cron contexts
  EXCEPTION WHEN OTHERS THEN
    v_actor := NULL;
  END;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_log(table_name, row_id, operation, actor, new_data)
    VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', v_actor, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO audit_log(table_name, row_id, operation, actor, old_data, new_data)
    VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', v_actor, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSE  -- DELETE
    INSERT INTO audit_log(table_name, row_id, operation, actor, old_data)
    VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', v_actor, to_jsonb(OLD));
    RETURN OLD;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Attach to financial + PII tables
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['payments','invoices','invoice_items','sales','receipts','properties','clients']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS audit_%1$s ON %1$s', t);
    EXECUTE format(
      'CREATE TRIGGER audit_%1$s AFTER INSERT OR UPDATE OR DELETE ON %1$s
         FOR EACH ROW EXECUTE FUNCTION audit_row_change()', t);
  END LOOP;
END $$;

-- Lock the table down: append-only, admin-readable.
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON audit_log FROM anon, authenticated;
GRANT SELECT ON audit_log TO authenticated;   -- gated further by policy below

DROP POLICY IF EXISTS audit_log_select ON audit_log;
CREATE POLICY audit_log_select ON audit_log
  FOR SELECT TO authenticated USING (get_my_role() = 'admin');
-- No INSERT/UPDATE/DELETE policies → no role can mutate audit rows.
-- The SECURITY DEFINER trigger writes as the table owner, bypassing RLS.
