import { createClient } from '@/lib/supabase/browser'

/**
 * Get a signed URL for a passport image (private bucket).
 * Accepts either a storage path OR a legacy public URL — returns either.
 * Signed URL is valid for 1 hour.
 */
export async function getPassportUrl(passportRef: string | null): Promise<string | null> {
  if (!passportRef) return null

  // Backwards compat: if it's already a full URL, return as-is
  if (passportRef.startsWith('http')) return passportRef

  const supabase = createClient()
  const { data } = await supabase.storage.from('passports').createSignedUrl(passportRef, 3600)
  return data?.signedUrl ?? null
}
