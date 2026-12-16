import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4';
import { purgeExpiredPhotos } from './retention.ts';

// Server-only function. Never deploy without a long random secret and a scheduler
// that sends it through a protected channel. Do not expose it to browsers.
async function sameSecret(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(left)));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(right)));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const expected = Deno.env.get('PHOTO_PURGE_SECRET');
  const received = req.headers.get('x-photo-purge-secret');
  if (!expected || expected.length < 32 || !received || !(await sameSecret(expected, received))) return new Response('Unauthorized', { status: 401 });
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('Server not configured', { status: 500 });
  try {
    const client = createClient(url, key, { auth: { persistSession: false } });
    const removed = await purgeExpiredPhotos(client.storage.from('communication-photos'), Date.now());
    return Response.json({ removed });
  } catch {
    console.error('Communication photo purge failed');
    return new Response('Photo purge failed', { status: 500 });
  }
});
