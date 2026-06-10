-- ============================================================
-- 021 — Defense-in-depth: admin RPCs and trigger fns must not be
-- callable by anon. All of these already enforce role checks
-- internally; this removes the unauthenticated surface entirely.
-- Idempotent.
-- ============================================================
REVOKE EXECUTE ON FUNCTION close_period(DATE) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION reopen_period(DATE) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION match_bank_line(UUID, UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION unmatch_bank_line(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION ignore_bank_line(UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION get_my_role() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION audit_row_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION close_period(DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION reopen_period(DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION match_bank_line(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION unmatch_bank_line(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION ignore_bank_line(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_my_role() TO authenticated;
