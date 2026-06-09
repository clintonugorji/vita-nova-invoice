-- ============================================================
-- 004 — RLS LOCKDOWN: Only admins can DELETE
-- Run in Supabase → SQL Editor (AFTER 003)
-- ============================================================

-- Drop the wide-open "*_all" policies
DROP POLICY IF EXISTS "clients_all"        ON clients;
DROP POLICY IF EXISTS "properties_all"     ON properties;
DROP POLICY IF EXISTS "sales_all"          ON sales;
DROP POLICY IF EXISTS "payments_all"       ON payments;
DROP POLICY IF EXISTS "invoices_all"       ON invoices;
DROP POLICY IF EXISTS "invoice_items_all"  ON invoice_items;
DROP POLICY IF EXISTS "receipts_all"       ON receipts;
DROP POLICY IF EXISTS "email_history_all"  ON email_history;
DROP POLICY IF EXISTS "auth_users_all"     ON whatsapp_messages;

-- Helper: easier reads
-- get_my_role() already exists from migration 001

-- ─── Read/Write for all authenticated users, DELETE for admin only ───

-- Clients
CREATE POLICY "clients_select" ON clients FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "clients_insert" ON clients FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "clients_update" ON clients FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "clients_delete" ON clients FOR DELETE USING (get_my_role() = 'admin');

-- Properties
CREATE POLICY "properties_select" ON properties FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "properties_insert" ON properties FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "properties_update" ON properties FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "properties_delete" ON properties FOR DELETE USING (get_my_role() = 'admin');

-- Sales
CREATE POLICY "sales_select" ON sales FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "sales_insert" ON sales FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "sales_update" ON sales FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "sales_delete" ON sales FOR DELETE USING (get_my_role() = 'admin');

-- Payments — even admins should rarely delete payments (audit trail)
CREATE POLICY "payments_select" ON payments FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "payments_insert" ON payments FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "payments_update" ON payments FOR UPDATE USING (get_my_role() = 'admin');
CREATE POLICY "payments_delete" ON payments FOR DELETE USING (get_my_role() = 'admin');

-- Invoices
CREATE POLICY "invoices_select" ON invoices FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "invoices_insert" ON invoices FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "invoices_update" ON invoices FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "invoices_delete" ON invoices FOR DELETE USING (get_my_role() = 'admin');

-- Invoice items
CREATE POLICY "invoice_items_select" ON invoice_items FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "invoice_items_insert" ON invoice_items FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "invoice_items_update" ON invoice_items FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "invoice_items_delete" ON invoice_items FOR DELETE USING (auth.uid() IS NOT NULL);

-- Receipts — admin only delete (audit trail)
CREATE POLICY "receipts_select" ON receipts FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "receipts_insert" ON receipts FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "receipts_update" ON receipts FOR UPDATE USING (get_my_role() = 'admin');
CREATE POLICY "receipts_delete" ON receipts FOR DELETE USING (get_my_role() = 'admin');

-- Email history — read all, write all (so logging works), no delete
CREATE POLICY "email_history_select" ON email_history FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "email_history_insert" ON email_history FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "email_history_delete" ON email_history FOR DELETE USING (get_my_role() = 'admin');

-- WhatsApp messages
CREATE POLICY "whatsapp_select" ON whatsapp_messages FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "whatsapp_insert" ON whatsapp_messages FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "whatsapp_update" ON whatsapp_messages FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "whatsapp_delete" ON whatsapp_messages FOR DELETE USING (get_my_role() = 'admin');
