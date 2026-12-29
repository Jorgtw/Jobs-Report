
CREATE SCHEMA IF NOT EXISTS jr2_ops_private;
REVOKE ALL ON SCHEMA jr2_ops_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA jr2_ops_private TO authenticated;
CREATE OR REPLACE FUNCTION jr2_ops_private.finance_allowed(p_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT auth.uid() IS NOT NULL AND (
   EXISTS(SELECT 1 FROM public.user_companies uc WHERE uc.auth_id=auth.uid() AND uc.company_id=p_company_id AND lower(uc.role::text) IN ('admin','superadmin'))
   OR EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.workers w ON w.id=ur.user_id WHERE w.auth_id=auth.uid() AND lower(ur.role::text)='superadmin')
 )
$$;
REVOKE ALL ON FUNCTION jr2_ops_private.finance_allowed(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION jr2_ops_private.finance_allowed(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION jr2_ops_private.self_profiles()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'auth_id',w.auth_id,'company_id',w.company_id,'name',w.name,'role',w.role,'status',w.status,'username',w.username,'phone',w.phone,'email',w.email,'address',w.address,'subcontractor_id',w.subcontractor_id,'access_deleted_at',w.access_deleted_at,'created_at',w.created_at) ORDER BY w.created_at DESC),'[]'::jsonb)
 FROM public.workers w WHERE auth.uid() IS NOT NULL AND w.auth_id=auth.uid()
$$;
CREATE OR REPLACE FUNCTION public.jr2_ops_self_profiles() RETURNS jsonb LANGuage sql STABLE SET search_path=public,pg_temp AS $$ SELECT jr2_ops_private.self_profiles() $$;
REVOKE ALL ON FUNCTION jr2_ops_private.self_profiles(), public.jr2_ops_self_profiles() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION jr2_ops_private.self_profiles(), public.jr2_ops_self_profiles() TO authenticated;

CREATE OR REPLACE FUNCTION jr2_ops_private.read_data(p_company_id uuid,p_section text,p_date_from date,p_date_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_worker uuid; v_role text; v_result jsonb;
BEGIN
 SELECT w.id,lower(uc.role) INTO v_worker,v_role
 FROM public.workers w JOIN public.user_companies uc ON uc.auth_id=w.auth_id AND uc.company_id=w.company_id
 JOIN public.companies c ON c.id=w.company_id
 WHERE auth.uid() IS NOT NULL AND w.auth_id=auth.uid() AND w.company_id=p_company_id
   AND lower(w.status)='active' AND lower(c.status)='active' AND lower(uc.role) IN ('operator','worker','supervisor');
 IF v_worker IS NULL THEN RAISE EXCEPTION 'Operational access denied' USING ERRCODE='42501'; END IF;
 IF p_section='directory' THEN
   SELECT jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'company_id',w.company_id,'role',w.role,'status',w.status,
    'subcontractor_id',w.subcontractor_id,'created_at',w.created_at,
    'phone',CASE WHEN v_role='supervisor' THEN w.phone ELSE NULL END) ORDER BY w.name)
   INTO v_result FROM public.workers w WHERE w.company_id=p_company_id;
 ELSIF p_section='projects' THEN
   SELECT jsonb_agg(jsonb_build_object('id',p.id,'client_id',p.client_id,'company_id',p.company_id,'title',p.title,
     'site_address',p.site_address,'contact_person',p.contact_person,'phone',p.phone,'status',p.status,
     'created_at',p.created_at,'description',p.description,'is_internal',p.is_internal,'assigned_worker_ids',p.assigned_worker_ids,
     'checklist',p.checklist,'additional_contacts',p.additional_contacts,'worker_compensations',
        coalesce((SELECT jsonb_agg(jsonb_build_object('worker_id',x.worker_id,'method',x.method,'unit_name',x.unit_name))
        FROM public.project_worker_compensations x WHERE x.project_id=p.id AND (v_role='supervisor' OR x.worker_id=v_worker)),'[]'::jsonb)))
   INTO v_result FROM public.projects p WHERE p.company_id=p_company_id AND (coalesce(cardinality(p.assigned_worker_ids),0)=0 OR v_worker=ANY(p.assigned_worker_ids));
 ELSIF p_section='clients' THEN
   SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'status',c.status,'created_at',c.created_at,
      'contact_person',CASE WHEN v_role='supervisor' THEN c.contact_person ELSE NULL END,
      'phone',CASE WHEN v_role='supervisor' THEN c.phone ELSE NULL END,
      'email',CASE WHEN v_role='supervisor' THEN c.email ELSE NULL END))
   INTO v_result FROM public.clients c WHERE c.company_id=p_company_id AND EXISTS(SELECT 1 FROM public.projects p WHERE p.client_id=c.id AND p.company_id=p_company_id AND (coalesce(cardinality(p.assigned_worker_ids),0)=0 OR v_worker=ANY(p.assigned_worker_ids)));
 ELSIF p_section='subcontractors' THEN
   SELECT jsonb_agg(jsonb_build_object('id',s.id,'company_name',s.company_name,'status',s.status,'created_at',s.created_at,
      'contact_person',CASE WHEN v_role='supervisor' THEN s.contact_person ELSE NULL END,
      'phone',CASE WHEN v_role='supervisor' THEN s.phone ELSE NULL END,
      'email',CASE WHEN v_role='supervisor' THEN s.email ELSE NULL END))
   INTO v_result FROM public.subcontractors s WHERE s.company_id=p_company_id;
 ELSIF p_section='reports' THEN
   SELECT jsonb_agg(jsonb_build_object(
    'id',r.id,'project_id',r.project_id,'company_id',r.company_id,'created_by',r.created_by,'date',r.date,
    'start_time',r.start_time,'end_time',r.end_time,'break_hours',r.break_hours,'total_hours',r.total_hours,
    'manual_total_hours',r.manual_total_hours,'ordinary_hours',r.ordinary_hours,'overtime_hours',r.overtime_hours,
    'festive_hours',r.festive_hours,'night_hours',r.night_hours,'description',r.description,'Notes',r."Notes",
    'created_at',r.created_at,'completed_quantity',r.completed_quantity,'completed_activities',r.completed_activities,
    'activity_type',r.activity_type,'operational_can_edit',(v_role='supervisor' AND coalesce(r.invoice_status,'Pending')='Pending'),
    'additionalWorkers',coalesce((SELECT jsonb_agg(jsonb_build_object('worker_id',w.worker_id,'hours',w.hours,
     'startTime',w."startTime",'endTime',w."endTime",'breakHours',w."breakHours",'manual_total_hours',w.manual_total_hours,
     'ordinary_hours',w.ordinary_hours,'overtime_hours',w.overtime_hours,'festive_hours',w.festive_hours,'night_hours',w.night_hours,
     'person_name',w.person_name,'person_role',w.person_role,'membership_type',w.membership_type,'subcontractor_id',w.subcontractor_id,'completed_quantity',w.completed_quantity))
     FROM public.rapportini_workers w WHERE w.rapportino_id=r.id AND w.company_id=p_company_id),'[]'::jsonb),
    'expenses',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'type',e.type,'description',e.description,'amount',e.amount,'km',e.km,'worker_id',e.worker_id,'created_by',e.created_by,'category',e.category))
      FROM public.rapportini_expenses e WHERE e.rapportino_id=r.id AND e.company_id=p_company_id AND (v_role='supervisor' OR e.created_by=v_worker OR e.worker_id=v_worker)),'[]'::jsonb),
    'extraWork',coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'description',x.description,'pricing',x.pricing,'status','PENDING','workers',
      coalesce((SELECT jsonb_agg(jsonb_build_object('worker_id',ew.worker_id,'hours',ew.hours)) FROM public.jr2_report_extra_workers ew WHERE ew.extra_id=x.id AND ew.company_id=p_company_id),'[]'::jsonb)))
      FROM public.jr2_report_extras x WHERE x.report_id=r.id AND x.company_id=p_company_id),'[]'::jsonb)
   ) ORDER BY r.date DESC,r.id)
   INTO v_result FROM public.reports r JOIN public.projects p ON p.id=r.project_id AND p.company_id=r.company_id
   WHERE r.company_id=p_company_id AND (p_date_from IS NULL OR r.date>=p_date_from) AND (p_date_to IS NULL OR r.date<=p_date_to)
   AND (coalesce(cardinality(p.assigned_worker_ids),0)=0 OR v_worker=ANY(p.assigned_worker_ids))
   AND (v_role='supervisor' OR r.created_by=v_worker OR EXISTS(SELECT 1 FROM public.rapportini_workers w WHERE w.rapportino_id=r.id AND w.worker_id=v_worker) OR EXISTS(SELECT 1 FROM public.jr2_report_extras x JOIN public.jr2_report_extra_workers ew ON ew.extra_id=x.id WHERE x.report_id=r.id AND ew.worker_id=v_worker));
 ELSE RAISE EXCEPTION 'Unknown operational section'; END IF;
 RETURN coalesce(v_result,'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.jr2_ops_read(p_company_id uuid,p_section text,p_date_from date DEFAULT NULL,p_date_to date DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$SELECT jr2_ops_private.read_data(p_company_id,p_section,p_date_from,p_date_to)$$;
REVOKE ALL ON FUNCTION jr2_ops_private.read_data(uuid,text,date,date),public.jr2_ops_read(uuid,text,date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION jr2_ops_private.read_data(uuid,text,date,date),public.jr2_ops_read(uuid,text,date,date) TO authenticated;


CREATE POLICY ops_admin_boundary ON public.workers AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.projects AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.clients AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.subcontractors AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.reports AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.rapportini_workers AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.rapportini_expenses AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.jr2_report_extras AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.jr2_report_extra_workers AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.jr2_report_extra_financials AS RESTRICTIVE FOR ALL TO authenticated USING (jr2_ops_private.finance_allowed(company_id)) WITH CHECK (jr2_ops_private.finance_allowed(company_id));
CREATE POLICY ops_admin_boundary ON public.project_worker_compensations AS RESTRICTIVE FOR ALL TO authenticated USING (EXISTS(SELECT 1 FROM public.projects p WHERE p.id=project_worker_compensations.project_id AND jr2_ops_private.finance_allowed(p.company_id))) WITH CHECK (EXISTS(SELECT 1 FROM public.projects p WHERE p.id=project_worker_compensations.project_id AND jr2_ops_private.finance_allowed(p.company_id)));
CREATE POLICY ops_admin_boundary ON public.jr2_report_extra_worker_pay AS RESTRICTIVE FOR ALL TO authenticated USING (EXISTS(SELECT 1 FROM public.jr2_report_extras e WHERE e.id=jr2_report_extra_worker_pay.extra_id AND jr2_ops_private.finance_allowed(e.company_id))) WITH CHECK (EXISTS(SELECT 1 FROM public.jr2_report_extras e WHERE e.id=jr2_report_extra_worker_pay.extra_id AND jr2_ops_private.finance_allowed(e.company_id)));



CREATE OR REPLACE FUNCTION jr2_ops_private.supervisor_save(p_report_id uuid,p_company_id uuid,p_report jsonb,p_expenses jsonb,p_workers jsonb,p_extras jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_worker uuid; v_project uuid; v_result jsonb; v_id uuid; v_rep jsonb; v_exp jsonb:='[]'; v_workers jsonb; e jsonb; x jsonb; ew jsonb; w jsonb; v_allowed boolean; v_old public.reports%ROWTYPE; v_rate numeric; v_cost numeric;
BEGIN
 SELECT w.id INTO v_worker FROM public.workers w JOIN public.user_companies uc ON uc.auth_id=w.auth_id AND uc.company_id=w.company_id JOIN public.companies c ON c.id=w.company_id
 WHERE auth.uid() IS NOT NULL AND w.auth_id=auth.uid() AND w.company_id=p_company_id AND lower(w.status)='active' AND lower(c.status)='active' AND lower(uc.role)='supervisor';
 IF v_worker IS NULL THEN RAISE EXCEPTION 'Supervisor access denied' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_report) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid report'; END IF;
 IF p_report_id IS NOT NULL THEN
   SELECT * INTO v_old FROM public.reports WHERE id=p_report_id AND company_id=p_company_id FOR UPDATE;
   IF NOT FOUND OR coalesce(v_old.invoice_status,'Pending')<>'Pending' OR NOT EXISTS(SELECT 1 FROM public.projects p WHERE p.id=v_old.project_id AND p.company_id=p_company_id AND (coalesce(cardinality(p.assigned_worker_ids),0)=0 OR v_worker=ANY(p.assigned_worker_ids))) THEN RAISE EXCEPTION 'Report unavailable for operational edit' USING ERRCODE='42501'; END IF;
   IF p_expenses IS NOT NULL OR p_extras IS NOT NULL THEN RAISE EXCEPTION 'Existing expenses and extra work require administrative review' USING ERRCODE='42501'; END IF;
 END IF;
 v_project:=coalesce((p_report->>'project_id')::uuid,v_old.project_id);
 IF NOT EXISTS(SELECT 1 FROM public.projects p WHERE p.id=v_project AND p.company_id=p_company_id AND (coalesce(cardinality(p.assigned_worker_ids),0)=0 OR v_worker=ANY(p.assigned_worker_ids))) THEN RAISE EXCEPTION 'Project unavailable' USING ERRCODE='42501'; END IF;
 IF to_regprocedure('public.can_write_in_current_mode(uuid,text)') IS NOT NULL THEN
   EXECUTE 'SELECT public.can_write_in_current_mode($1,$2)' INTO v_allowed USING p_company_id,CASE WHEN p_report_id IS NULL THEN 'insert_report' ELSE 'update_report' END;
   IF NOT coalesce(v_allowed,false) THEN RAISE EXCEPTION 'Report writing unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_report_id IS NULL AND to_regprocedure('public.can_create_due_to_billing(uuid)') IS NOT NULL THEN
   EXECUTE 'SELECT public.can_create_due_to_billing($1)' INTO v_allowed USING p_company_id;
   IF NOT coalesce(v_allowed,false) THEN RAISE EXCEPTION 'Report creation unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 v_rep:=p_report-'invoice_status'-'created_at'-'company_id';
 IF p_report_id IS NULL THEN
   v_rep:=v_rep||jsonb_build_object('invoice_status','Pending','created_by',coalesce((p_report->>'created_by')::uuid,v_worker));
   IF p_expenses IS NOT NULL THEN
     IF jsonb_typeof(p_expenses)<>'array' OR jsonb_array_length(p_expenses)>100 THEN RAISE EXCEPTION 'Invalid expenses'; END IF;
     FOR e IN SELECT value FROM jsonb_array_elements(p_expenses) LOOP
       IF jsonb_typeof(e->'amount') IS DISTINCT FROM 'number' OR (e->>'amount')::numeric<0 THEN RAISE EXCEPTION 'Invalid expense'; END IF;
       v_exp:=v_exp||jsonb_build_array((e-'billable_amount'-'is_billable'-'vat_rate'-'created_by'-'company_id'-'rapportino_id')||jsonb_build_object('created_by',v_worker,'is_billable',false,'vat_rate',0));
     END LOOP;
   END IF;
 ELSE v_exp:=NULL; END IF;
 IF p_workers IS NOT NULL THEN
   IF jsonb_typeof(p_workers)<>'array' OR jsonb_array_length(p_workers)>100 THEN RAISE EXCEPTION 'Invalid workers'; END IF;
   v_workers:='[]';
   FOR w IN SELECT value FROM jsonb_array_elements(p_workers) LOOP
     v_rate:=0; v_cost:=0;
     IF p_report_id IS NOT NULL THEN SELECT coalesce(hourly_rate,0),coalesce(total_cost,0) INTO v_rate,v_cost FROM public.rapportini_workers WHERE rapportino_id=p_report_id AND worker_id=(w->>'worker_id')::uuid LIMIT 1; END IF;
     v_workers:=v_workers||jsonb_build_array((w-'hourly_rate'-'total_cost'-'company_id')||jsonb_build_object('hourly_rate',coalesce(v_rate,0),'total_cost',coalesce(v_cost,0)));
   END LOOP;
 END IF;
 v_result:=public.save_report_atomic(p_report_id,p_company_id,v_rep,v_exp,v_workers);
 v_id:=(v_result->>'id')::uuid;
 IF p_report_id IS NULL AND p_extras IS NOT NULL THEN
  IF jsonb_typeof(p_extras)<>'array' OR jsonb_array_length(p_extras)>100 THEN RAISE EXCEPTION 'Invalid extras'; END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(p_extras) LOOP
    IF jsonb_typeof(x->'workers') IS DISTINCT FROM 'array' OR length(btrim(coalesce(x->>'description',''))) NOT BETWEEN 1 AND 2000 OR x->>'pricing' NOT IN ('FIXED','HOURLY') THEN RAISE EXCEPTION 'Invalid extra'; END IF;
    INSERT INTO public.jr2_report_extras(id,report_id,company_id,description,pricing,status) VALUES ((x->>'id')::uuid,v_id,p_company_id,btrim(x->>'description'),x->>'pricing','PENDING');
    FOR ew IN SELECT value FROM jsonb_array_elements(x->'workers') LOOP
       IF NOT EXISTS(SELECT 1 FROM public.workers w2 WHERE w2.id=(ew->>'workerId')::uuid AND w2.company_id=p_company_id) OR jsonb_typeof(ew->'hours') IS DISTINCT FROM 'number' OR (ew->>'hours')::numeric<0 OR (ew->>'hours')::numeric>10000 THEN RAISE EXCEPTION 'Invalid extra worker' USING ERRCODE='42501'; END IF;
       INSERT INTO public.jr2_report_extra_workers(extra_id,company_id,worker_id,hours) VALUES ((x->>'id')::uuid,p_company_id,(ew->>'workerId')::uuid,(ew->>'hours')::numeric);
    END LOOP;
  END LOOP;
 END IF;
 RETURN jsonb_build_object('id',v_id);
END $$;
CREATE OR REPLACE FUNCTION public.jr2_supervisor_save_report(p_report_id uuid,p_company_id uuid,p_report jsonb,p_expenses jsonb,p_workers jsonb,p_extras jsonb)
RETURNS jsonb LANGUAGE sql SET search_path=public,pg_temp AS $$SELECT jr2_ops_private.supervisor_save(p_report_id,p_company_id,p_report,p_expenses,p_workers,p_extras)$$;
REVOKE ALL ON FUNCTION jr2_ops_private.supervisor_save(uuid,uuid,jsonb,jsonb,jsonb,jsonb),public.jr2_supervisor_save_report(uuid,uuid,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION jr2_ops_private.supervisor_save(uuid,uuid,jsonb,jsonb,jsonb,jsonb),public.jr2_supervisor_save_report(uuid,uuid,jsonb,jsonb,jsonb,jsonb) TO authenticated;


CREATE OR REPLACE FUNCTION jr2_extra_private.jr2_save_report_with_extras(p_report_id uuid, p_company_id uuid, p_report jsonb, p_expenses jsonb, p_workers jsonb, p_extras jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  result jsonb;
  extra jsonb;
  person jsonb;
  new_id uuid;
  v_report_id uuid;
  total_hours numeric;
  v_allowed boolean;
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_companies uc
    where uc.auth_id=auth.uid() and uc.company_id=p_company_id
      and uc.role in ('admin','superadmin')
  ) then raise exception 'Not authorized' using errcode='42501'; end if;
  if not exists(select 1 from public.companies c where c.id=p_company_id and c.status='active') then
    raise exception 'Company unavailable' using errcode='42501'; end if;
  if to_regprocedure('public.can_write_in_current_mode(uuid,text)') is not null then
    execute 'select public.can_write_in_current_mode($1,$2)' into v_allowed
      using p_company_id, case when p_report_id is null then 'insert_report' else 'update_report' end;
    if not coalesce(v_allowed,false) then raise exception 'Report writing unavailable' using errcode='42501'; end if;
  end if;
  if p_report_id is null and to_regprocedure('public.can_create_due_to_billing(uuid)') is not null then
    execute 'select public.can_create_due_to_billing($1)' into v_allowed using p_company_id;
    if not coalesce(v_allowed,false) then raise exception 'Report creation unavailable' using errcode='42501'; end if;
  end if;
  if p_extras is not null and jsonb_typeof(p_extras) is distinct from 'array' then
    raise exception 'Invalid extras';
  end if;
  result := public.save_report_atomic(p_report_id,p_company_id,p_report,p_expenses,p_workers);
  v_report_id := (result->>'id')::uuid;
  if p_extras is null then return result; end if;

  delete from public.jr2_report_extras e where e.report_id=v_report_id and e.company_id=p_company_id;
  for extra in select value from jsonb_array_elements(p_extras) loop
    if jsonb_typeof(extra) is distinct from 'object' or jsonb_typeof(extra->'workers') is distinct from 'array'
       or (extra->>'pricing') not in ('FIXED','HOURLY') or (extra->>'status') not in ('PENDING','APPROVED')
       or length(btrim(coalesce(extra->>'description',''))) not between 1 and 2000 then
      raise exception 'Invalid extra';
    end if;
    new_id := (extra->>'id')::uuid;
    if new_id is null then raise exception 'Extra id required'; end if;
    total_hours := 0;
    insert into public.jr2_report_extras(id,report_id,company_id,description,pricing,status)
      values(new_id,v_report_id,p_company_id,btrim(extra->>'description'),extra->>'pricing',extra->>'status');
    for person in select value from jsonb_array_elements(extra->'workers') loop
      if jsonb_typeof(person) is distinct from 'object' or person->>'workerId' is null
        or jsonb_typeof(person->'hours') is distinct from 'number' then raise exception 'Invalid extra worker'; end if;
      if not exists(select 1 from public.workers w where w.id=(person->>'workerId')::uuid and w.company_id=p_company_id)
        then raise exception 'Worker unavailable' using errcode='42501'; end if;
      insert into public.jr2_report_extra_workers(extra_id,company_id,worker_id,hours)
        values(new_id,p_company_id,(person->>'workerId')::uuid,(person->>'hours')::numeric);
      total_hours := total_hours + (person->>'hours')::numeric;
      if person ? 'compensation' and person->'compensation' <> 'null'::jsonb then
        if jsonb_typeof(person->'compensation') <> 'number' then raise exception 'Invalid compensation'; end if;
        insert into public.jr2_report_extra_worker_pay(extra_id,worker_id,amount)
          values(new_id,(person->>'workerId')::uuid,(person->>'compensation')::numeric);
      end if;
    end loop;
    if extra->>'status'='APPROVED' and (
       (extra->>'pricing'='FIXED' and jsonb_typeof(extra->'fixedPrice') is distinct from 'number') or
       (extra->>'pricing'='HOURLY' and (jsonb_typeof(extra->'hourlyPrice') is distinct from 'number' or total_hours<=0))
    ) then raise exception 'Approved extra requires price and hours'; end if;
    if extra ? 'fixedPrice' or extra ? 'hourlyPrice' then
      if extra ? 'fixedPrice' and extra->'fixedPrice' <> 'null'::jsonb and jsonb_typeof(extra->'fixedPrice') <> 'number' then raise exception 'Invalid fixed price'; end if;
      if extra ? 'hourlyPrice' and extra->'hourlyPrice' <> 'null'::jsonb and jsonb_typeof(extra->'hourlyPrice') <> 'number' then raise exception 'Invalid hourly price'; end if;
      insert into public.jr2_report_extra_financials(extra_id,company_id,fixed_price,hourly_price)
        values(new_id,p_company_id,(extra->>'fixedPrice')::numeric,(extra->>'hourlyPrice')::numeric);
    end if;
  end loop;
  return result;
end $function$
;
CREATE OR REPLACE FUNCTION jr2_extra_private.worker_reports(p_company_id uuid,p_date_from date,p_date_to date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$SELECT jr2_ops_private.read_data(p_company_id,'reports',p_date_from,p_date_to)$$;;
CREATE OR REPLACE FUNCTION jr2_extra_private.worker_save_report(p_company_id uuid, p_report jsonb, p_expenses jsonb, p_extras jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_worker uuid := jr2_extra_private.worker_id(p_company_id); v_report jsonb; v_result jsonb; x jsonb; ew jsonb; e jsonb; v_expenses jsonb := '[]'::jsonb; v_allowed boolean;
begin
  if to_regprocedure('public.can_write_in_current_mode(uuid,text)') is not null then
    execute 'select public.can_write_in_current_mode($1,$2)' into v_allowed using p_company_id,'insert_report';
    if not coalesce(v_allowed,false) then raise exception 'Report writing unavailable' using errcode='42501'; end if;
  end if;
  if to_regprocedure('public.can_create_due_to_billing(uuid)') is not null then
    execute 'select public.can_create_due_to_billing($1)' into v_allowed using p_company_id;
    if not coalesce(v_allowed,false) then raise exception 'Report creation unavailable' using errcode='42501'; end if;
  end if;
  if jsonb_typeof(p_report) is distinct from 'object' or jsonb_typeof(p_extras) is distinct from 'array'
    or jsonb_array_length(p_extras)>100 or jsonb_typeof(p_expenses) is distinct from 'array' or jsonb_array_length(p_expenses)>100 then
    raise exception 'Invalid report'; end if;
  if not exists(select 1 from public.projects p where p.id=(p_report->>'project_id')::uuid and p.company_id=p_company_id
    and (coalesce(cardinality(p.assigned_worker_ids),0)=0 or v_worker=any(p.assigned_worker_ids))) then
    raise exception 'Project unavailable' using errcode='42501'; end if;
  for e in select value from jsonb_array_elements(p_expenses) loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'amount') is distinct from 'number' or (e->>'amount')::numeric<0 then raise exception 'Invalid expense'; end if;
    e := (e - 'billable_amount' - 'is_billable' - 'vat_rate' - 'worker_id' - 'created_by' - 'company_id' - 'rapportino_id') || jsonb_build_object('worker_id',case when upper(e->>'type')='CANTIERE' then null else v_worker end,'created_by',v_worker,'is_billable',false,'vat_rate',0);
    v_expenses := v_expenses || jsonb_build_array(e);
  end loop;
  for x in select value from jsonb_array_elements(p_extras) loop
    if jsonb_typeof(x) is distinct from 'object' or x ? 'fixedPrice' or x ? 'hourlyPrice' or x->>'status' is distinct from 'PENDING'
       or x->>'pricing' not in ('FIXED','HOURLY') or jsonb_typeof(x->'workers') is distinct from 'array'
       or jsonb_array_length(x->'workers')>1 or length(btrim(coalesce(x->>'description',''))) not between 1 and 2000 then
      raise exception 'Invalid extra'; end if;
    for ew in select value from jsonb_array_elements(x->'workers') loop
      if jsonb_typeof(ew) is distinct from 'object' or ew ? 'compensation' or (ew->>'workerId')::uuid is distinct from v_worker
         or jsonb_typeof(ew->'hours') is distinct from 'number' or (ew->>'hours')::numeric<0 or (ew->>'hours')::numeric>10000 then
        raise exception 'Invalid extra worker'; end if;
    end loop;
  end loop;
  v_report := (p_report - 'created_by' - 'company_id' - 'created_at' - 'invoice_status') || jsonb_build_object('created_by',v_worker,'company_id',p_company_id,'invoice_status','Pending');
  v_result := public.save_report_atomic(null,p_company_id,v_report,v_expenses,'[]'::jsonb);
  for x in select value from jsonb_array_elements(p_extras) loop
    insert into public.jr2_report_extras(id,report_id,company_id,description,pricing,status)
      values((x->>'id')::uuid,(v_result->>'id')::uuid,p_company_id,btrim(x->>'description'),x->>'pricing','PENDING');
    for ew in select value from jsonb_array_elements(x->'workers') loop
      insert into public.jr2_report_extra_workers(extra_id,company_id,worker_id,hours)
        values((x->>'id')::uuid,p_company_id,v_worker,(ew->>'hours')::numeric);
    end loop;
  end loop;
  return jsonb_build_object('id',v_result->>'id');
end $function$
;


CREATE OR REPLACE FUNCTION jr2_ops_private.update_self(p_worker_id uuid,p_name text,p_email text,p_phone text,p_address text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 UPDATE public.workers w SET name=p_name,email=p_email,phone=p_phone,address=p_address
 WHERE auth.uid() IS NOT NULL AND w.id=p_worker_id AND w.auth_id=auth.uid() AND lower(w.status)='active'
 AND w.access_deleted_at IS NULL AND EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.auth_id=auth.uid() AND uc.company_id=w.company_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Profile access denied' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.jr2_ops_update_self(p_worker_id uuid,p_name text,p_email text,p_phone text,p_address text)
RETURNS boolean LANGUAGE sql SET search_path=public,pg_temp AS $$ SELECT jr2_ops_private.update_self(p_worker_id,p_name,p_email,p_phone,p_address) $$;
REVOKE ALL ON FUNCTION jr2_ops_private.update_self(uuid,text,text,text,text),public.jr2_ops_update_self(uuid,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION jr2_ops_private.update_self(uuid,text,text,text,text),public.jr2_ops_update_self(uuid,text,text,text,text) TO authenticated;
CREATE POLICY jr2_ops_admin_expenses ON public.rapportini_expenses AS PERMISSIVE FOR ALL TO authenticated USING (
  jr2_ops_private.finance_allowed(company_id) AND EXISTS (SELECT 1 FROM public.reports r WHERE r.id=rapportini_expenses.rapportino_id AND r.company_id=rapportini_expenses.company_id)
) WITH CHECK (
  jr2_ops_private.finance_allowed(company_id) AND EXISTS (SELECT 1 FROM public.reports r WHERE r.id=rapportini_expenses.rapportino_id AND r.company_id=rapportini_expenses.company_id)
  AND (worker_id IS NULL OR EXISTS (SELECT 1 FROM public.workers w WHERE w.id=rapportini_expenses.worker_id AND w.company_id=rapportini_expenses.company_id))
  AND (created_by IS NULL OR EXISTS (SELECT 1 FROM public.workers w WHERE w.id=rapportini_expenses.created_by AND w.company_id=rapportini_expenses.company_id))
);
