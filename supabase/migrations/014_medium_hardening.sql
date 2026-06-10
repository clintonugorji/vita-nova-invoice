-- ============================================================
-- 014 — MEDIUM hardening: duplicate-payment guard + tighten
-- over-permissive RLS write policies (advisor 0024).
-- Idempotent.
-- ============================================================

-- ── Duplicate-payment guard (issue M2) ──────────────────────
-- Block the same reference_number being recorded twice on one sale
-- (double-click / re-submit). Only applies when a reference exists.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_sale_reference_unique
  ON payments(sale_id, reference_number)
  WHERE reference_number IS NOT NULL AND reference_number <> '';

-- ── Tighten USING(true) write policies (advisor M4) ─────────
-- payment_schedules + installment_reminders are written ONLY by the
-- SECURITY DEFINER RPC (generate_payment_schedule / queue_installment_reminders)
-- and the service-role cron worker — both bypass RLS. So direct
-- authenticated writes are never needed; restrict them to admins.
DROP POLICY IF EXISTS payment_schedules_insert ON payment_schedules;
DROP POLICY IF EXISTS payment_schedules_update ON payment_schedules;
CREATE POLICY payment_schedules_insert ON payment_schedules
  FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');
CREATE POLICY payment_schedules_update ON payment_schedules
  FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

DROP POLICY IF EXISTS reminders_insert ON installment_reminders;
DROP POLICY IF EXISTS reminders_update ON installment_reminders;
CREATE POLICY reminders_insert ON installment_reminders
  FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');
CREATE POLICY reminders_update ON installment_reminders
  FOR UPDATE TO authenticated USING (get_my_role() = 'admin');
