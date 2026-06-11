-- ============================================================
-- 024 — Client email becomes optional
-- Imported client lists often arrive incomplete. Only the name is
-- truly required to create a record; email/phone/address can be
-- filled in later. Sending an invoice still requires an email —
-- enforced at the point of sending with a clear message, not at
-- the point of record creation. Idempotent.
-- ============================================================

ALTER TABLE clients ALTER COLUMN email DROP NOT NULL;

-- Normalize legacy empty strings to NULL so "missing" means one thing
UPDATE clients SET email = NULL WHERE email IS NOT NULL AND trim(email) = '';
