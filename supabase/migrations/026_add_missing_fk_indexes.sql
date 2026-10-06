-- Cover foreign keys flagged by the performance advisor (0001_unindexed_foreign_keys)
CREATE INDEX IF NOT EXISTS idx_clients_created_by ON public.clients (created_by);
CREATE INDEX IF NOT EXISTS idx_installment_reminders_client_id ON public.installment_reminders (client_id);
CREATE INDEX IF NOT EXISTS idx_installment_reminders_sale_id ON public.installment_reminders (sale_id);
CREATE INDEX IF NOT EXISTS idx_invoices_sale_id ON public.invoices (sale_id);
CREATE INDEX IF NOT EXISTS idx_receipts_client_id ON public.receipts (client_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_client_id ON public.whatsapp_messages (client_id);
