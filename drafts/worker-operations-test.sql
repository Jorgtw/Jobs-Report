-- Draft for the test project. The caller must be an active company worker.
create function jr2_extra_private.worker_id(p_company_id uuid) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_worker uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select w.id into v_worker from public.workers w
    join public.user_companies uc on uc.auth_id=w.auth_id and uc.company_id=w.company_id
    join public.companies c on c.id=w.company_id
    where w.auth_id=auth.uid() and w.company_id=p_company_id
      and lower(uc.role) in ('operator','worker') and lower(w.status)='active' and c.status='active';
  if v_worker is null then raise exception 'Worker access denied' using errcode='42501'; end if;
  return v_worker;
end $$;
revoke all on function jr2_extra_private.worker_id(uuid) from public, anon, authenticated;

create function jr2_extra_private.worker_projects(p_company_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_worker uuid := jr2_extra_private.worker_id(p_company_id);
begin
  return coalesce((select jsonb_agg(
    jsonb_build_object(
      'id',p.id, 'client_id',p.client_id, 'company_id',p.company_id,
      'title',p.title, 'site_address',p.site_address, 'contact_person',p.contact_person,
      'phone',p.phone, 'economic_type',p.economic_type, 'status',p.status,
      'created_at',p.created_at, 'description',p.description, 'is_internal',p.is_internal,
      'assigned_worker_ids',p.assigned_worker_ids, 'checklist',p.checklist,
      'additional_contacts',p.additional_contacts) ||
    jsonb_build_object('worker_compensations',coalesce((select jsonb_agg(jsonb_build_object(
      'worker_id',c.worker_id,'method',c.method,'unit_name',c.unit_name))
      from public.project_worker_compensations c where c.project_id=p.id and c.worker_id=v_worker),'[]'::jsonb))
    ) from public.projects p where p.company_id=p_company_id
      and (coalesce(cardinality(p.assigned_worker_ids),0)=0 or v_worker=any(p.assigned_worker_ids))),'[]'::jsonb);
end $$;

create function jr2_extra_private.worker_clients(p_company_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_worker uuid := jr2_extra_private.worker_id(p_company_id);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'status',c.status,'created_at',c.created_at))
    from public.clients c where c.company_id=p_company_id and exists (
      select 1 from public.projects p where p.client_id=c.id and p.company_id=p_company_id
      and (coalesce(cardinality(p.assigned_worker_ids),0)=0 or v_worker=any(p.assigned_worker_ids)))),'[]'::jsonb);
end $$;

create function jr2_extra_private.worker_reports(p_company_id uuid, p_date_from date, p_date_to date) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_worker uuid := jr2_extra_private.worker_id(p_company_id);
begin
  return coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object(
    'additionalWorkers',coalesce((select jsonb_agg(to_jsonb(w) - 'hourly_rate' - 'total_cost') from public.rapportini_workers w where w.rapportino_id=r.id),'[]'::jsonb),
    'expenses',coalesce((select jsonb_agg(to_jsonb(e) - 'billable_amount') from public.rapportini_expenses e where e.rapportino_id=r.id),'[]'::jsonb),
    'extraWork',coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object(
      'workers',coalesce((select jsonb_agg(jsonb_build_object('worker_id',ew.worker_id,'hours',ew.hours)) from public.jr2_report_extra_workers ew where ew.extra_id=x.id),'[]'::jsonb)
    )) from public.jr2_report_extras x where x.report_id=r.id and x.company_id=p_company_id),'[]'::jsonb)
  ) order by r.date desc,r.id) from public.reports r join public.projects p on p.id=r.project_id and p.company_id=r.company_id
    where r.company_id=p_company_id and (p_date_from is null or r.date>=p_date_from) and (p_date_to is null or r.date<=p_date_to)
      and (coalesce(cardinality(p.assigned_worker_ids),0)=0 or v_worker=any(p.assigned_worker_ids))
      and (r.created_by=v_worker or exists(select 1 from public.rapportini_workers aw where aw.rapportino_id=r.id and aw.worker_id=v_worker)
        or exists(select 1 from public.jr2_report_extras x join public.jr2_report_extra_workers ew on ew.extra_id=x.id where x.report_id=r.id and ew.worker_id=v_worker))),'[]'::jsonb);
end $$;

create function jr2_extra_private.worker_save_report(p_company_id uuid, p_report jsonb, p_expenses jsonb, p_extras jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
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
    e := (e - 'billable_amount' - 'worker_id' - 'created_by' - 'company_id' - 'rapportino_id') || jsonb_build_object('worker_id',case when upper(e->>'type')='CANTIERE' then null else v_worker end,'created_by',v_worker);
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
  return v_result;
end $$;

revoke all on function jr2_extra_private.worker_projects(uuid), jr2_extra_private.worker_clients(uuid), jr2_extra_private.worker_reports(uuid,date,date), jr2_extra_private.worker_save_report(uuid,jsonb,jsonb,jsonb) from public, anon;
grant execute on function jr2_extra_private.worker_projects(uuid), jr2_extra_private.worker_clients(uuid), jr2_extra_private.worker_reports(uuid,date,date), jr2_extra_private.worker_save_report(uuid,jsonb,jsonb,jsonb) to authenticated;

create function public.jr2_worker_projects(p_company_id uuid) returns jsonb language sql security invoker set search_path=public,pg_temp as $$ select jr2_extra_private.worker_projects(p_company_id) $$;
create function public.jr2_worker_clients(p_company_id uuid) returns jsonb language sql security invoker set search_path=public,pg_temp as $$ select jr2_extra_private.worker_clients(p_company_id) $$;
create function public.jr2_worker_reports(p_company_id uuid,p_date_from date default null,p_date_to date default null) returns jsonb language sql security invoker set search_path=public,pg_temp as $$ select jr2_extra_private.worker_reports(p_company_id,p_date_from,p_date_to) $$;
create function public.jr2_worker_save_report(p_company_id uuid,p_report jsonb,p_expenses jsonb,p_extras jsonb) returns jsonb language sql security invoker set search_path=public,pg_temp as $$ select jr2_extra_private.worker_save_report(p_company_id,p_report,p_expenses,p_extras) $$;
revoke all on function public.jr2_worker_projects(uuid), public.jr2_worker_clients(uuid), public.jr2_worker_reports(uuid,date,date), public.jr2_worker_save_report(uuid,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.jr2_worker_projects(uuid), public.jr2_worker_clients(uuid), public.jr2_worker_reports(uuid,date,date), public.jr2_worker_save_report(uuid,jsonb,jsonb,jsonb) to authenticated;
