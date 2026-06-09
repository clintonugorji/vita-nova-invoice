-- Queue installment reminders 3 days before due date.
-- A reminder = a row in installment_reminders. The actual send happens
-- when WhatsApp/email is configured + a worker reads pending rows.

CREATE TABLE IF NOT EXISTS installment_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES payment_schedules(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','email')),
  remind_at DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped')),
  sent_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (schedule_id, channel)
);

CREATE INDEX IF NOT EXISTS idx_reminders_pending ON installment_reminders(remind_at, status) WHERE status = 'pending';

ALTER TABLE installment_reminders ENABLE ROW LEVEL SECURITY;
CREATE POLICY reminders_select ON installment_reminders FOR SELECT TO authenticated USING (true);
CREATE POLICY reminders_insert ON installment_reminders FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY reminders_update ON installment_reminders FOR UPDATE TO authenticated USING (true);

-- Queue reminders for installments due in next 3 days that don't yet have one
CREATE OR REPLACE FUNCTION queue_installment_reminders() RETURNS INT AS $$
DECLARE v_count INT;
BEGIN
  WITH inserted AS (
    INSERT INTO installment_reminders (schedule_id, sale_id, client_id, channel, remind_at)
    SELECT ps.id, ps.sale_id, s.client_id, 'whatsapp', CURRENT_DATE
    FROM payment_schedules ps
    JOIN sales s ON s.id = ps.sale_id
    WHERE ps.status IN ('pending','partial')
      AND ps.due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '3 days'
    ON CONFLICT (schedule_id, channel) DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_count FROM inserted;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Daily at 08:00 UTC (09:00 WAT) — queue tomorrow's reminders
SELECT cron.schedule('queue-installment-reminders', '0 8 * * *', $$SELECT queue_installment_reminders()$$);
