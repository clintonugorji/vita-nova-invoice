-- ============================================================
-- 005 — STORAGE: make passports bucket private + auth RLS
-- Run in Supabase → SQL Editor
-- ============================================================

-- Make the bucket private (no anonymous reads)
UPDATE storage.buckets
SET public = false
WHERE id = 'passports';

-- Drop any existing storage policies on this bucket
DROP POLICY IF EXISTS "passports_auth_read"   ON storage.objects;
DROP POLICY IF EXISTS "passports_auth_insert" ON storage.objects;
DROP POLICY IF EXISTS "passports_auth_update" ON storage.objects;
DROP POLICY IF EXISTS "passports_admin_delete" ON storage.objects;

-- Only authenticated users can read; signed URLs bypass these but app-level UI uses them
CREATE POLICY "passports_auth_read"   ON storage.objects FOR SELECT
  USING (bucket_id = 'passports' AND auth.uid() IS NOT NULL);

CREATE POLICY "passports_auth_insert" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'passports' AND auth.uid() IS NOT NULL);

CREATE POLICY "passports_auth_update" ON storage.objects FOR UPDATE
  USING (bucket_id = 'passports' AND auth.uid() IS NOT NULL);

CREATE POLICY "passports_admin_delete" ON storage.objects FOR DELETE
  USING (bucket_id = 'passports' AND get_my_role() = 'admin');
