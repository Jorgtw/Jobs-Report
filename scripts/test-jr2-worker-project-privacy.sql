-- Test database only. Creates synthetic records and rolls back all changes.
-- Checks that current and future project columns do not leak to workers.
BEGIN;
ALTER TABLE public.projects ADD COLUMN hourly_rate numeric, ADD COLUMN jr2_private_probe text;
INSERT INTO auth.users(id) VALUES ('f11a1111-1111-4111-8111-111111111111');
INSERT INTO public.companies(id,name,status) VALUES ('f22a1111-1111-4111-8111-111111111111','JR2 privacy probe','active');
INSERT INTO public.workers(id,auth_id,company_id,name,status) VALUES ('f33a1111-1111-4111-8111-111111111111','f11a1111-1111-4111-8111-111111111111','f22a1111-1111-4111-8111-111111111111','JR2 worker','active');
INSERT INTO public.user_companies(auth_id,company_id,role) VALUES ('f11a1111-1111-4111-8111-111111111111','f22a1111-1111-4111-8111-111111111111','worker');
INSERT INTO public.projects(id,company_id,title,status,hourly_rate,jr2_private_probe) VALUES ('f44a1111-1111-4111-8111-111111111111','f22a1111-1111-4111-8111-111111111111','Privacy probe','active',123,'private');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f11a1111-1111-4111-8111-111111111111',true);
DO $$ DECLARE obj jsonb; BEGIN
 obj := public.jr2_worker_projects('f22a1111-1111-4111-8111-111111111111')->0;
 IF obj IS NULL OR obj->>'title' <> 'Privacy probe' THEN RAISE EXCEPTION 'Project missing'; END IF;
 IF obj ?| array['hourly_rate','hourly_sale_price','total_amount','internal_note','jr2_private_probe'] THEN RAISE EXCEPTION 'Private column exposed'; END IF;
 IF NOT (obj ? 'worker_compensations' AND obj ? 'checklist' AND obj ? 'additional_contacts') THEN RAISE EXCEPTION 'Expected fields missing'; END IF;
END $$;
ROLLBACK;
