-- ============================================================
-- 007 — Auto-overdue via pg_cron (runs hourly)
-- Run in Supabase → SQL Editor
-- Requires pg_cron extension (enable in Database → Extensions if not already)
-- ============================================================

-- Enable pg_cron if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Function: mark any 'sent' invoice with due_date < today as 'overdue'
CREATE OR REPLACE FUNCTION mark_overdue_invoices()
RETURNS INTEGER AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE invoices
  SET status = 'overdue', updated_at = NOW()
  WHERE status = 'sent' AND due_date < CURRENT_DATE;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Schedule: run every hour on the hour
-- (drop existing schedule first if re-running)
SELECT cron.unschedule('mark-overdue-invoices') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'mark-overdue-invoices'
);

SELECT cron.schedule(
  'mark-overdue-invoices',
  '0 * * * *',
  $$SELECT mark_overdue_invoices()$$
);
