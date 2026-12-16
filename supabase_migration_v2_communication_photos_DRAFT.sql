-- DRAFT ONLY: apply exclusively to a disposable isolated test project after review.
-- Depends on internal_communications RLS: authenticated users must only see
-- messages they are entitled to read. Audit all permissive policies first.
BEGIN;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('communication-photos', 'communication-photos', false, 4194304, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;

-- Object names: company UUID / message UUID / random UUID.jpg.
CREATE POLICY jr2_communication_photo_read ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id = 'communication-photos'
  AND created_at > now() - interval '60 days'
  AND EXISTS (
    SELECT 1 FROM public.internal_communications m
    WHERE m.company_id::text = (storage.foldername(name))[1]
      AND m.id::text = (storage.foldername(name))[2]
  )
);
CREATE POLICY jr2_communication_photo_insert ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'communication-photos'
  AND array_length(storage.foldername(name), 1) = 2
  AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  AND EXISTS (
    SELECT 1 FROM public.internal_communications m
    JOIN public.workers w ON w.id = m.sender_id
    JOIN public.user_companies uc ON uc.auth_id = auth.uid() AND uc.company_id = m.company_id
    WHERE w.auth_id = auth.uid()
      AND m.company_id::text = (storage.foldername(name))[1]
      AND m.id::text = (storage.foldername(name))[2]
  )
);
-- No authenticated update or delete policy. Retention must delete via Storage API,
-- not direct SQL against storage.objects. No scheduling is installed by this script.
COMMIT;
