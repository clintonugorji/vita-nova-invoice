-- ============================================================
-- 027 — AI Weekly Briefing
--
-- briefing_metrics(p_end): every number the AI briefing talks about,
-- computed here in SQL. The AI never calculates; it only explains
-- this JSON. Covers the 7 days ending p_end (inclusive) and compares
-- with the 7 days before that.
--
-- ai_briefings: stored briefings (the metrics snapshot + the AI's
-- write-up), readable by admins only. Rows are immutable.
-- Idempotent.
-- ============================================================

CREATE OR REPLACE FUNCTION public.briefing_metrics(p_end DATE DEFAULT CURRENT_DATE)
RETURNS json
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
WITH bounds AS (
  SELECT p_end - 6  AS cur_start, p_end AS cur_end,
         p_end - 13 AS prev_start, p_end - 7 AS prev_end
),
live_payments AS (
  SELECT p.*
  FROM payments p
  LEFT JOIN sales s ON s.id = p.sale_id
  WHERE (p.sale_id IS NULL OR s.deleted_at IS NULL)
    AND p.payment_date <= p_end
),
live_sales AS (
  SELECT * FROM sales WHERE deleted_at IS NULL AND purchase_date <= p_end
),
paid_per_sale AS (
  SELECT sale_id, SUM(amount) AS paid FROM live_payments GROUP BY sale_id
),
-- unpaid part of every installment that is past due as at p_end
overdue_inst AS (
  SELECT ls.client_id, ps.sale_id, ps.due_date,
         GREATEST(ps.amount - ps.paid_amount, 0) AS unpaid,
         p_end - ps.due_date AS days_late
  FROM payment_schedules ps
  JOIN live_sales ls ON ls.id = ps.sale_id
  WHERE ps.due_date < p_end
    AND ps.amount > ps.paid_amount
),
client_overdue AS (
  SELECT oi.client_id,
         SUM(oi.unpaid)       AS overdue_amount,
         MAX(oi.days_late)    AS days_oldest_overdue,
         COUNT(*)             AS overdue_installments
  FROM overdue_inst oi
  GROUP BY oi.client_id
),
estate_rows AS (
  SELECT pr.estate_name,
         COUNT(*)                                       AS plots_total,
         COUNT(*) FILTER (WHERE pr.status = 'sold')     AS plots_sold,
         COUNT(*) FILTER (WHERE pr.status = 'reserved') AS plots_reserved,
         COUNT(*) FILTER (WHERE pr.status = 'available') AS plots_available
  FROM properties pr
  GROUP BY pr.estate_name
),
estate_money AS (
  SELECT pr.estate_name,
         COALESCE(SUM(ls.sale_price), 0)                           AS contract_value,
         COALESCE(SUM(COALESCE(pps.paid, 0)), 0)                   AS collected,
         COALESCE(SUM(GREATEST(ls.sale_price - COALESCE(pps.paid, 0), 0)), 0) AS outstanding
  FROM live_sales ls
  JOIN properties pr ON pr.id = ls.property_id
  LEFT JOIN paid_per_sale pps ON pps.sale_id = ls.id
  GROUP BY pr.estate_name
)
SELECT json_build_object(
  'period_start', (SELECT cur_start FROM bounds),
  'period_end',   (SELECT cur_end FROM bounds),

  'collections', json_build_object(
    'this_week_net',  (SELECT COALESCE(SUM(amount), 0) FROM live_payments, bounds
                        WHERE payment_date BETWEEN cur_start AND cur_end),
    'last_week_net',  (SELECT COALESCE(SUM(amount), 0) FROM live_payments, bounds
                        WHERE payment_date BETWEEN prev_start AND prev_end),
    'this_week_payment_count', (SELECT COUNT(*) FROM live_payments, bounds
                        WHERE entry_type = 'payment' AND payment_date BETWEEN cur_start AND cur_end),
    'this_week_reversals_and_refunds', (SELECT COALESCE(SUM(amount), 0) FROM live_payments, bounds
                        WHERE entry_type IN ('reversal','refund') AND payment_date BETWEEN cur_start AND cur_end)
  ),

  'new_sales', json_build_object(
    'this_week_count', (SELECT COUNT(*) FROM live_sales, bounds WHERE purchase_date BETWEEN cur_start AND cur_end),
    'this_week_value', (SELECT COALESCE(SUM(sale_price), 0) FROM live_sales, bounds WHERE purchase_date BETWEEN cur_start AND cur_end),
    'last_week_count', (SELECT COUNT(*) FROM live_sales, bounds WHERE purchase_date BETWEEN prev_start AND prev_end),
    'last_week_value', (SELECT COALESCE(SUM(sale_price), 0) FROM live_sales, bounds WHERE purchase_date BETWEEN prev_start AND prev_end)
  ),

  'receivables', json_build_object(
    'total_contract_value', (SELECT COALESCE(SUM(sale_price), 0) FROM live_sales),
    'total_collected',      (SELECT COALESCE(SUM(amount), 0) FROM live_payments),
    'total_outstanding',    (SELECT COALESCE(SUM(GREATEST(ls.sale_price - COALESCE(pps.paid, 0), 0)), 0)
                               FROM live_sales ls LEFT JOIN paid_per_sale pps ON pps.sale_id = ls.id),
    'overdue_total',        (SELECT COALESCE(SUM(unpaid), 0) FROM overdue_inst),
    'overdue_1_30',         (SELECT COALESCE(SUM(unpaid), 0) FROM overdue_inst WHERE days_late BETWEEN 1 AND 30),
    'overdue_31_60',        (SELECT COALESCE(SUM(unpaid), 0) FROM overdue_inst WHERE days_late BETWEEN 31 AND 60),
    'overdue_61_90',        (SELECT COALESCE(SUM(unpaid), 0) FROM overdue_inst WHERE days_late BETWEEN 61 AND 90),
    'overdue_90_plus',      (SELECT COALESCE(SUM(unpaid), 0) FROM overdue_inst WHERE days_late > 90),
    'clients_overdue',      (SELECT COUNT(*) FROM client_overdue)
  ),

  'top_overdue_clients', COALESCE((
    SELECT json_agg(t ORDER BY t.overdue_amount DESC)
    FROM (
      SELECT c.client_name,
             co.overdue_amount,
             co.days_oldest_overdue,
             co.overdue_installments,
             (SELECT MAX(lp.payment_date) FROM live_payments lp
                JOIN live_sales ls ON ls.id = lp.sale_id
               WHERE ls.client_id = co.client_id AND lp.entry_type = 'payment') AS last_payment_date
      FROM client_overdue co
      JOIN clients c ON c.id = co.client_id
      ORDER BY co.overdue_amount DESC
      LIMIT 5
    ) t
  ), '[]'::json),

  'due_next_7_days', json_build_object(
    'amount', (SELECT COALESCE(SUM(GREATEST(ps.amount - ps.paid_amount, 0)), 0)
                 FROM payment_schedules ps JOIN live_sales ls ON ls.id = ps.sale_id
                WHERE ps.due_date BETWEEN p_end AND p_end + 6 AND ps.amount > ps.paid_amount),
    'installments', (SELECT COUNT(*)
                 FROM payment_schedules ps JOIN live_sales ls ON ls.id = ps.sale_id
                WHERE ps.due_date BETWEEN p_end AND p_end + 6 AND ps.amount > ps.paid_amount)
  ),

  'estates', COALESCE((
    SELECT json_agg(e ORDER BY e.contract_value DESC)
    FROM (
      SELECT er.estate_name,
             er.plots_total, er.plots_sold, er.plots_reserved, er.plots_available,
             COALESCE(em.contract_value, 0) AS contract_value,
             COALESCE(em.collected, 0)      AS collected,
             COALESCE(em.outstanding, 0)    AS outstanding,
             CASE WHEN COALESCE(em.contract_value, 0) > 0
                  THEN ROUND(100.0 * em.collected / em.contract_value, 1)
                  ELSE NULL END             AS collection_rate_pct
      FROM estate_rows er
      LEFT JOIN estate_money em ON em.estate_name = er.estate_name
    ) e
  ), '[]'::json)
);
$function$;

REVOKE EXECUTE ON FUNCTION public.briefing_metrics(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.briefing_metrics(DATE) TO authenticated, service_role;

-- ── Stored briefings ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS ai_briefings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_start DATE NOT NULL,
  period_end   DATE NOT NULL,
  metrics      JSONB NOT NULL,          -- exact numbers the briefing was written from
  content      JSONB NOT NULL,          -- { headline, wins[], risks[], actions[] }
  model        TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('manual', 'scheduled')),
  created_by   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_briefings_created ON ai_briefings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_briefings_created_by ON ai_briefings(created_by);

ALTER TABLE ai_briefings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ai_briefings FROM anon, authenticated;
GRANT SELECT, INSERT ON ai_briefings TO authenticated;
GRANT ALL ON ai_briefings TO service_role;

DROP POLICY IF EXISTS ai_briefings_select ON ai_briefings;
CREATE POLICY ai_briefings_select ON ai_briefings
  FOR SELECT TO authenticated USING (get_my_role() = 'admin');

DROP POLICY IF EXISTS ai_briefings_insert ON ai_briefings;
CREATE POLICY ai_briefings_insert ON ai_briefings
  FOR INSERT TO authenticated
  WITH CHECK (get_my_role() = 'admin' AND source = 'manual' AND created_by = auth.uid());
-- No UPDATE/DELETE policies: briefings are an immutable record.
-- The weekly cron writes with the service role, which bypasses RLS.
