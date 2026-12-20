-- Run inside a rolled-back transaction after installing the draft functions.
select set_config('request.jwt.claim.sub',(select uc.auth_id::text from public.reports r join public.user_companies uc on uc.company_id=r.company_id where uc.role='admin' and uc.auth_id is not null limit 1),true);
select set_config('jrtest.report',(select r.id::text from public.reports r join public.user_companies uc on uc.company_id=r.company_id where uc.auth_id=auth.uid() and uc.role='admin' limit 1),true);
select set_config('jrtest.company',(select r.company_id::text from public.reports r where r.id=current_setting('jrtest.report')::uuid),true);
select set_config('jrtest.worker',(select r.created_by::text from public.reports r where r.id=current_setting('jrtest.report')::uuid),true);
select set_config('jrtest.project',(select r.project_id::text from public.reports r where r.id=current_setting('jrtest.report')::uuid),true);
insert into public.jr2_report_extras(id,report_id,company_id,description,pricing,status)
  values('d7777777-7777-4777-8777-777777777777',current_setting('jrtest.report')::uuid,current_setting('jrtest.company')::uuid,'Extra approvato','FIXED','APPROVED');
insert into public.jr2_report_extra_financials(extra_id,company_id,fixed_price)
  values('d7777777-7777-4777-8777-777777777777',current_setting('jrtest.company')::uuid,500);
update public.projects set assigned_worker_ids=array[current_setting('jrtest.worker')::uuid] where id=(select project_id from public.reports where id=current_setting('jrtest.report')::uuid);
insert into public.reports(id,company_id,project_id,created_by,date,description,ordinary_hours,festive_hours,night_hours)
  values('e7777777-7777-4777-8777-777777777777',current_setting('jrtest.company')::uuid,current_setting('jrtest.project')::uuid,
    (select id from public.workers where company_id=current_setting('jrtest.company')::uuid and id<>current_setting('jrtest.worker')::uuid limit 1),
    '2026-12-20','Extra-only participant',0,0,0);
insert into public.jr2_report_extras(id,report_id,company_id,description,pricing,status)
  values('f7777777-7777-4777-8777-777777777777','e7777777-7777-4777-8777-777777777777',current_setting('jrtest.company')::uuid,'Extra','FIXED','PENDING');
insert into public.jr2_report_extra_workers(extra_id,company_id,worker_id,hours)
  values('f7777777-7777-4777-8777-777777777777',current_setting('jrtest.company')::uuid,current_setting('jrtest.worker')::uuid,2);
update public.user_companies set role='operator' where auth_id=auth.uid() and company_id=current_setting('jrtest.company')::uuid;
set local role authenticated;
do $$ declare company uuid := current_setting('jrtest.company')::uuid; worker uuid := current_setting('jrtest.worker')::uuid; projects jsonb; reports jsonb; report jsonb; extras jsonb; saved jsonb; checklist_before jsonb; begin
  projects:=public.jr2_worker_projects(company);
  if jsonb_array_length(projects)=0 then raise exception 'missing assigned project'; end if;
  if exists(select 1 from jsonb_array_elements(projects) p where p ? 'hourly_sale_price' or p ? 'total_amount' or p ? 'internal_note') then raise exception 'project financial information leaked'; end if;
  checklist_before:=projects->0->'checklist';
  report:=jsonb_build_object('project_id',projects->0->>'id','date','2026-12-20','description','Test operator','start_time','08:00','end_time','09:00','total_hours',1,'ordinary_hours',1,'activity_type','work','completed_activities',jsonb_build_array(jsonb_build_object('id','occasional','text','Attività occasionale')));
  extras:=jsonb_build_array(jsonb_build_object('id','c7777777-7777-4777-8777-777777777777','description','Pulizia extra','pricing','HOURLY','status','PENDING','workers',jsonb_build_array(jsonb_build_object('workerId',worker,'hours',1.5))));
  saved:=public.jr2_worker_save_report(company,report,'[]'::jsonb,extras);
  if saved->>'id' is null then raise exception 'report not saved'; end if;
  if saved->'completed_activities'->0->>'text' is distinct from 'Attività occasionale' then raise exception 'one-off activity not saved'; end if;
  if public.jr2_worker_projects(company)->0->'checklist' is distinct from checklist_before then raise exception 'project checklist changed'; end if;
  reports:=public.jr2_worker_reports(company,null,null);
  if not exists(select 1 from jsonb_array_elements(reports) r where r->>'id'='e7777777-7777-4777-8777-777777777777') then raise exception 'extra-only worker cannot see report'; end if;
  if not exists(select 1 from jsonb_array_elements(reports) r where r->>'id'=saved->>'id' and jsonb_array_length(r->'extraWork')=1) then raise exception 'extra not returned'; end if;
  if exists(select 1 from jsonb_array_elements(reports) r cross join lateral jsonb_array_elements(r->'extraWork') x where x ? 'financials' or x ? 'fixedPrice' or x ? 'hourlyPrice' or x ? 'fixed_price' or x ? 'hourly_price') then raise exception 'extra prices leaked'; end if;
  if exists(select 1 from public.jr2_report_extra_financials) then raise exception 'financial table visible to worker'; end if;
  begin
    perform public.jr2_worker_save_report(company,report,'[]'::jsonb,jsonb_set(extras,'{0,hourlyPrice}','100'::jsonb));
    raise exception 'price injection succeeded';
  exception when raise_exception then if sqlerrm='price injection succeeded' then raise; end if; end;
  begin
    perform public.jr2_worker_save_report(company,report,'[]'::jsonb,jsonb_set(extras,'{0,status}','"APPROVED"'::jsonb));
    raise exception 'approval injection succeeded';
  exception when raise_exception then if sqlerrm='approval injection succeeded' then raise; end if; end;
  begin
    perform public.jr2_worker_save_report(company,report,'[]'::jsonb,jsonb_set(extras,'{0,workers,0,compensation}','100'::jsonb));
    raise exception 'worker pay injection succeeded';
  exception when raise_exception then if sqlerrm='worker pay injection succeeded' then raise; end if; end;
  begin
    perform public.jr2_worker_projects('00000000-0000-4000-8000-000000000001'::uuid);
    raise exception 'cross-company access succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.projects set assigned_worker_ids=array[(select id from public.workers where company_id=current_setting('jrtest.company')::uuid and id<>current_setting('jrtest.worker')::uuid limit 1)]
where id=(select project_id from public.reports where id=current_setting('jrtest.report')::uuid);
set local role authenticated;
do $$ begin
  if exists(select 1 from jsonb_array_elements(public.jr2_worker_projects(current_setting('jrtest.company')::uuid)) p
    where p->>'id'=current_setting('jrtest.project')) then
    raise exception 'unassigned project visible';
  end if;
  begin
    perform public.jr2_worker_save_report(current_setting('jrtest.company')::uuid,
      jsonb_build_object('project_id',current_setting('jrtest.project'),'description','Not assigned'), '[]'::jsonb,'[]'::jsonb);
    raise exception 'unassigned project write succeeded';
  exception when insufficient_privilege then null; end;
end $$;
