-- ============================================================
-- 022 — Aged receivables report
-- Per-client outstanding balance bucketed by how overdue the
-- unpaid installments are (1-30 / 31-60 / 61-90 / 90+ days).
-- Outstanding not covered by an overdue installment is "not yet due"
-- (includes sales without a payment schedule).
-- SECURITY INVOKER: runs under the caller's RLS. Idempotent.
-- ============================================================

CREATE OR REPLACE FUNCTION aged_receivables()
RETURNS TABLE (
  client_id UUID,
  client_name TEXT,
  total_outstanding NUMERIC,
  not_due NUMERIC,
  overdue_1_30 NUMERIC,
  overdue_31_60 NUMERIC,
  overdue_61_90 NUMERIC,
  overdue_90_plus NUMERIC
)
LANGUAGE sql STABLE SET search_path = public, pg_temp
AS $$
WITH pos AS (
  SELECT s.id AS sale_id, s.client_id,
         GREATEST(s.sale_price - COALESCE(p.paid, 0), 0) AS outstanding
  FROM sales s
  LEFT JOIN LATERAL (
    SELECT SUM(amount) AS paid FROM payments WHERE sale_id = s.id
  ) p ON true
  WHERE s.deleted_at IS NULL
),
buckets AS (
  SELECT ps.sale_id,
    COALESCE(SUM(GREATEST(ps.amount - ps.paid_amount, 0))
      FILTER (WHERE CURRENT_DATE - ps.due_date BETWEEN 1 AND 30), 0)  AS b1,
    COALESCE(SUM(GREATEST(ps.amount - ps.paid_amount, 0))
      FILTER (WHERE CURRENT_DATE - ps.due_date BETWEEN 31 AND 60), 0) AS b2,
    COALESCE(SUM(GREATEST(ps.amount - ps.paid_amount, 0))
      FILTER (WHERE CURRENT_DATE - ps.due_date BETWEEN 61 AND 90), 0) AS b3,
    COALESCE(SUM(GREATEST(ps.amount - ps.paid_amount, 0))
      FILTER (WHERE CURRENT_DATE - ps.due_date > 90), 0)              AS b4
  FROM payment_schedules ps
  WHERE ps.due_date < CURRENT_DATE
  GROUP BY ps.sale_id
)
SELECT
  c.id,
  c.client_name,
  SUM(pos.outstanding),
  SUM(GREATEST(pos.outstanding - COALESCE(b.b1,0) - COALESCE(b.b2,0) - COALESCE(b.b3,0) - COALESCE(b.b4,0), 0)),
  SUM(COALESCE(b.b1,0)),
  SUM(COALESCE(b.b2,0)),
  SUM(COALESCE(b.b3,0)),
  SUM(COALESCE(b.b4,0))
FROM pos
JOIN clients c ON c.id = pos.client_id
LEFT JOIN buckets b ON b.sale_id = pos.sale_id
WHERE pos.outstanding > 0
GROUP BY c.id, c.client_name
ORDER BY SUM(pos.outstanding) DESC;
$$;

REVOKE EXECUTE ON FUNCTION aged_receivables() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION aged_receivables() TO authenticated;
