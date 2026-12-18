-- Synthetic test database only. All fixtures, grants and policies are rolled back.
-- Does not model production policies; policies are temporary and illustrative.
BEGIN;
GRANT SELECT ON public.user_companies TO authenticated;
GRANT SELECT ON public.workers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.projects, public.project_worker_compensations TO authenticated;
CREATE POLICY temp_membership ON public.user_companies FOR SELECT TO authenticated USING (auth_id = auth.uid());
CREATE POLICY temp_worker_self ON public.workers FOR SELECT TO authenticated USING (auth_id = auth.uid());
CREATE POLICY temp_projects_read ON public.projects FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id = auth.uid() AND uc.company_id = projects.company_id));
CREATE POLICY temp_projects_insert ON public.projects FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id = auth.uid() AND uc.company_id = projects.company_id AND uc.role IN ('admin','supervisor')));
CREATE POLICY temp_projects_update ON public.projects FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id = auth.uid() AND uc.company_id = projects.company_id AND uc.role IN ('admin','supervisor')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id = auth.uid() AND uc.company_id = projects.company_id AND uc.role IN ('admin','supervisor')));
CREATE POLICY temp_compensations_read ON public.project_worker_compensations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p JOIN public.user_companies uc ON uc.company_id = p.company_id WHERE p.id = project_worker_compensations.project_id AND uc.auth_id = auth.uid() AND (uc.role IN ('admin','supervisor') OR EXISTS (SELECT 1 FROM public.workers w WHERE w.id = project_worker_compensations.worker_id AND w.auth_id = auth.uid() AND w.company_id = p.company_id))));
CREATE POLICY temp_compensations_insert ON public.project_worker_compensations FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p JOIN public.user_companies uc ON uc.company_id = p.company_id WHERE p.id = project_worker_compensations.project_id AND uc.auth_id = auth.uid() AND uc.role IN ('admin','supervisor')));
CREATE POLICY temp_compensations_update ON public.project_worker_compensations FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p JOIN public.user_companies uc ON uc.company_id = p.company_id WHERE p.id = project_worker_compensations.project_id AND uc.auth_id = auth.uid() AND uc.role IN ('admin','supervisor')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects p JOIN public.user_companies uc ON uc.company_id = p.company_id WHERE p.id = project_worker_compensations.project_id AND uc.auth_id = auth.uid() AND uc.role IN ('admin','supervisor')));
INSERT INTO auth.users(id) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
INSERT INTO public.companies(id,name) VALUES
  ('11111111-1111-4111-8111-111111111111','Test A'),
  ('22222222-2222-4222-8222-222222222222','Test B');
INSERT INTO public.workers(id,auth_id,company_id,name) VALUES
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','Worker A'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',NULL,'11111111-1111-4111-8111-111111111111','Worker B');
INSERT INTO public.user_companies(auth_id,company_id,role) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','admin'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','worker'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','22222222-2222-4222-8222-222222222222','admin');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
DO $$ DECLARE result jsonb; BEGIN
  result := public.save_project_with_compensations(NULL,'{"company_id":"11111111-1111-4111-8111-111111111111","title":"Test permissions"}'::jsonb,'{"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb":{"method":"hourly","hourlyRate":250},"dddddddd-dddd-4ddd-8ddd-dddddddddddd":{"method":"hourly","hourlyRate":300}}'::jsonb);
  IF result->>'title' <> 'Test permissions' THEN RAISE EXCEPTION 'admin create failed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE title='Test permissions') THEN RAISE EXCEPTION 'worker cannot read company project'; END IF;
  UPDATE public.projects SET title='Direct unauthorized update' WHERE title='Test permissions';
  IF FOUND THEN RAISE EXCEPTION 'worker direct update allowed'; END IF;
  IF (SELECT count(*) FROM public.project_worker_compensations) <> 1 OR NOT EXISTS (SELECT 1 FROM public.project_worker_compensations WHERE worker_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' AND hourly_rate=250) THEN RAISE EXCEPTION 'worker cannot read only own compensation'; END IF;
  UPDATE public.project_worker_compensations SET hourly_rate=999;
  IF FOUND THEN RAISE EXCEPTION 'worker direct compensation update allowed'; END IF;
  BEGIN
    INSERT INTO public.projects(company_id,title) VALUES('11111111-1111-4111-8111-111111111111','Direct unauthorized create');
    RAISE EXCEPTION 'worker direct create allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.save_project_with_compensations(NULL,'{"company_id":"11111111-1111-4111-8111-111111111111","title":"Denied"}'::jsonb,NULL);
    RAISE EXCEPTION 'worker allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.projects WHERE company_id='11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'cross-company read'; END IF;
  BEGIN
    PERFORM public.save_project_with_compensations(NULL,'{"company_id":"11111111-1111-4111-8111-111111111111","title":"Denied"}'::jsonb,NULL);
    RAISE EXCEPTION 'cross-company write';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
