-- ============================================================
-- 102 — SaaS Phase 2: tighten function grants (advisor 0028/0029)
-- Trigger functions and cron jobs are never called by clients, so
-- no client role should hold EXECUTE on them. The remaining definer
-- RPCs stay callable by `authenticated` only — each one now enforces
-- its own role check AND org scoping internally. Idempotent.
-- ============================================================

-- Trigger functions: fired by the engine, not via RPC
REVOKE EXECUTE ON FUNCTION set_org_id()                 FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION set_org_from_invoice()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION set_org_from_sale()          FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION set_org_from_payment()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION generate_invoice_number()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION generate_receipt_number()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION update_updated_at()          FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION snapshot_receipt()           FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION set_bank_line_hash()         FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_no_overpayment()     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_invoice_immutable()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_invoice_items_immutable() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_invoice_no_hard_delete()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_period_lock_payments()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_period_lock_invoices()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_period_lock_sales()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION enforce_property_capacity()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION sales_sync_property_status()      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION properties_units_changed()        FROM PUBLIC, anon, authenticated;

-- Cron-only functions: service role runs them
REVOKE EXECUTE ON FUNCTION mark_overdue_invoices()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION mark_overdue_installments()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION queue_installment_reminders() FROM PUBLIC, anon, authenticated;

-- Definer RPCs the app legitimately calls: authenticated only, never anon.
-- (Each enforces admin role and/or org scope internally as of 101.)
REVOKE EXECUTE ON FUNCTION generate_payment_schedule(uuid, integer, text, date, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION allocate_payment_to_schedule(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION close_period(DATE)            FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION reopen_period(DATE)           FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION match_bank_line(UUID, UUID)   FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION unmatch_bank_line(UUID)       FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION ignore_bank_line(UUID, TEXT)  FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION current_org_id()              FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION is_org_admin()                FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION get_my_role()                 FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generate_payment_schedule(uuid, integer, text, date, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION allocate_payment_to_schedule(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION close_period(DATE)            TO authenticated;
GRANT EXECUTE ON FUNCTION reopen_period(DATE)           TO authenticated;
GRANT EXECUTE ON FUNCTION match_bank_line(UUID, UUID)   TO authenticated;
GRANT EXECUTE ON FUNCTION unmatch_bank_line(UUID)       TO authenticated;
GRANT EXECUTE ON FUNCTION ignore_bank_line(UUID, TEXT)  TO authenticated;
GRANT EXECUTE ON FUNCTION current_org_id()              TO authenticated;
GRANT EXECUTE ON FUNCTION is_org_admin()                TO authenticated;
GRANT EXECUTE ON FUNCTION get_my_role()                 TO authenticated;
