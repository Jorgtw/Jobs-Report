-- Transactional synthetic RLS test, ONLY for Jobs-Report-2-Test (pquwmzbbmltenwugqdam).
-- This is not a production schema. It leaves no database rows, policies, or buckets.
-- Storage rows inserted here exist only inside this rolled-back transaction and
-- do not represent uploaded files; a real API test is separately required.
BEGIN;
CREATE TABLE public.workers (id uuid PRIMARY KEY, auth_id uuid NOT NULL, company_id uuid NOT NULL);
CREATE TABLE public.internal_communications (id uuid PRIMARY KEY, company_id uuid NOT NULL, sender_id uuid NOT NULL, target_id text);
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_communications ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_membership ON public.user_companies FOR SELECT TO authenticated USING (auth_id = auth.uid());
CREATE POLICY fixture_workers ON public.workers FOR SELECT TO authenticated USING (auth_id = auth.uid());
CREATE POLICY fixture_messages ON public.internal_communications FOR SELECT TO authenticated USING (
 EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id = auth.uid() AND uc.company_id = internal_communications.company_id)
 AND EXISTS (SELECT 1 FROM public.workers w WHERE w.auth_id = auth.uid() AND (w.id = internal_communications.sender_id OR w.id::text = internal_communications.target_id))
);
GRANT SELECT ON public.user_companies,public.workers,public.internal_communications TO authenticated;
INSERT INTO public.user_companies(auth_id,company_id,role) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','admin'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','operator'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','operator'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','22222222-2222-4222-8222-222222222222','operator');
INSERT INTO public.workers(id,auth_id,company_id) VALUES
 ('aaaaaaaa-aaaa-4aaa-9aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111'),
 ('bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111'),
 ('cccccccc-cccc-4ccc-9ccc-cccccccccccc','cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111'),
 ('dddddddd-dddd-4ddd-9ddd-dddddddddddd','dddddddd-dddd-4ddd-8ddd-dddddddddddd','22222222-2222-4222-8222-222222222222');
INSERT INTO public.internal_communications VALUES ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-9aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb');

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


-- Storage metadata only, rolled back: no object content is created.
INSERT INTO storage.objects(bucket_id,name,created_at) VALUES
 ('communication-photos','11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333/44444444-4444-4444-8444-444444444444.jpg',now()),
 ('communication-photos','11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333/55555555-5555-4555-8555-555555555555.jpg',now()-interval '61 days');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='communication-photos') <> 1 THEN RAISE EXCEPTION 'Sender access or expiry failed'; END IF;
 INSERT INTO storage.objects(bucket_id,name) VALUES ('communication-photos','11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333/66666666-6666-4666-8666-666666666666.jpg');
END $$;
SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='communication-photos') <> 2 THEN RAISE EXCEPTION 'Recipient access failed'; END IF;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES ('communication-photos','11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333/77777777-7777-4777-8777-777777777777.jpg');
  RAISE EXCEPTION 'Recipient upload incorrectly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);
DO $$ BEGIN IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='communication-photos') THEN RAISE EXCEPTION 'Other worker can read'; END IF; END $$;
SELECT set_config('request.jwt.claim.sub','dddddddd-dddd-4ddd-8ddd-dddddddddddd',true);
DO $$ BEGIN IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='communication-photos') THEN RAISE EXCEPTION 'Other company can read'; END IF; END $$;
RESET ROLE;
ROLLBACK;
