-- Public viewing for receipts (mirrors invoices.public_token)
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS public_token UUID;

-- Backfill existing receipts with tokens so old receipts are viewable too
UPDATE receipts SET public_token = gen_random_uuid() WHERE public_token IS NULL;

-- Auto-assign a token on every new receipt
ALTER TABLE receipts ALTER COLUMN public_token SET DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_public_token ON receipts(public_token);
