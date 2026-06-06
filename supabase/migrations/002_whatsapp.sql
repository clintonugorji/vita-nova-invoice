-- WhatsApp messages log
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id      UUID REFERENCES clients(id) ON DELETE SET NULL,
  phone_number   TEXT NOT NULL,
  message_type   TEXT NOT NULL CHECK (message_type IN ('invoice','payment_due','overdue','payment_confirmation')),
  template_name  TEXT NOT NULL,
  wa_message_id  TEXT,
  reference_id   UUID,
  status         TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','delivered','read','failed')),
  error_message  TEXT,
  sent_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at   TIMESTAMPTZ,
  read_at        TIMESTAMPTZ,
  failed_at      TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for webhook lookups by wa_message_id
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_wa_id ON whatsapp_messages(wa_message_id);

-- RLS
ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth_users_all" ON whatsapp_messages FOR ALL USING (auth.uid() IS NOT NULL);
