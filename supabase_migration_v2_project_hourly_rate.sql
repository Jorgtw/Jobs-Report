-- TEST ONLY; requires project contacts migration. Compare deployed RPC before use.
BEGIN;
ALTER TABLE public.project_worker_compensations ADD COLUMN IF NOT EXISTS hourly_rate numeric CHECK (hourly_rate >= 0 AND hourly_rate <= 1000000000000);
CREATE OR REPLACE FUNCTION public.save_project_with_compensations(p_project_id uuid, p_project jsonb, p_terms jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE saved public.projects; payload public.projects; entry record;
BEGIN
  -- Do not rely on legacy project write policies: explicitly bind the caller
  -- to the requested company, while retaining normal service-role operations.
  IF current_user NOT IN ('postgres','service_role','supabase_admin') AND NOT (
    COALESCE(public.is_super_admin(),false) OR EXISTS (
      SELECT 1 FROM public.user_companies uc
      WHERE uc.auth_id=auth.uid() AND uc.company_id=(p_project->>'company_id')::uuid
      AND uc.role::text IN ('admin','supervisor','superadmin')
    )
  ) THEN RAISE EXCEPTION 'Project access denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO payload FROM jsonb_populate_record(NULL::public.projects,p_project);
  IF p_project_id IS NULL THEN
    INSERT INTO public.projects(company_id,client_id,title,description,checklist,additional_contacts,site_address,contact_person,phone,internal_note,status,economic_type,hourly_sale_price,total_amount,is_internal,assigned_worker_ids,created_at)
    VALUES(payload.company_id,payload.client_id,payload.title,payload.description,COALESCE(payload.checklist,'[]'::jsonb),COALESCE(payload.additional_contacts,'[]'::jsonb),payload.site_address,payload.contact_person,payload.phone,payload.internal_note,payload.status,payload.economic_type,payload.hourly_sale_price,payload.total_amount,payload.is_internal,payload.assigned_worker_ids,COALESCE(payload.created_at,now()))
    RETURNING * INTO saved;
  ELSE
    SELECT * INTO saved FROM public.projects WHERE id=p_project_id AND company_id=payload.company_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Project not found or access denied' USING ERRCODE='42501'; END IF;
    SELECT * INTO payload FROM jsonb_populate_record(saved,p_project);
    UPDATE public.projects SET client_id=payload.client_id,title=payload.title,description=payload.description,checklist=COALESCE(payload.checklist,'[]'::jsonb),additional_contacts=COALESCE(payload.additional_contacts,'[]'::jsonb),
      site_address=payload.site_address,contact_person=payload.contact_person,phone=payload.phone,internal_note=payload.internal_note,
      status=payload.status,economic_type=payload.economic_type,hourly_sale_price=payload.hourly_sale_price,total_amount=payload.total_amount,
      is_internal=payload.is_internal,assigned_worker_ids=payload.assigned_worker_ids
    WHERE id=p_project_id AND company_id=payload.company_id RETURNING * INTO saved;
    IF NOT FOUND THEN RAISE EXCEPTION 'Project not found or access denied' USING ERRCODE='42501'; END IF;
  END IF;
  IF p_terms IS NOT NULL THEN
    IF jsonb_typeof(p_terms) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid compensation map'; END IF;
    FOR entry IN SELECT * FROM jsonb_each(p_terms) LOOP
      IF jsonb_typeof(entry.value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid compensation terms'; END IF;
      IF entry.value ? 'hourlyRate' AND jsonb_typeof(entry.value->'hourlyRate') <> 'number' THEN RAISE EXCEPTION 'Invalid hourly rate'; END IF;
      IF entry.value ? 'unitRate' AND jsonb_typeof(entry.value->'unitRate') <> 'number' THEN RAISE EXCEPTION 'Invalid unit rate'; END IF;
      IF entry.value ? 'fixedAmount' AND jsonb_typeof(entry.value->'fixedAmount') <> 'number' THEN RAISE EXCEPTION 'Invalid fixed amount'; END IF;
      IF entry.value ? 'unitName' AND jsonb_typeof(entry.value->'unitName') <> 'string' THEN RAISE EXCEPTION 'Invalid unit name'; END IF;
      INSERT INTO public.project_worker_compensations(project_id,worker_id,method,hourly_rate,unit_rate,unit_name,fixed_amount)
      VALUES(saved.id,entry.key::uuid,entry.value->>'method',(entry.value->>'hourlyRate')::numeric,(entry.value->>'unitRate')::numeric,entry.value->>'unitName',(entry.value->>'fixedAmount')::numeric)
      ON CONFLICT(project_id,worker_id) DO UPDATE SET method=EXCLUDED.method,hourly_rate=EXCLUDED.hourly_rate,unit_rate=EXCLUDED.unit_rate,unit_name=EXCLUDED.unit_name,fixed_amount=EXCLUDED.fixed_amount;
    END LOOP;
  END IF;
  RETURN to_jsonb(saved) || jsonb_build_object('worker_compensations',COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM public.project_worker_compensations c WHERE c.project_id=saved.id),'[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.save_project_with_compensations(uuid,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_project_with_compensations(uuid,jsonb,jsonb) TO authenticated,service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
