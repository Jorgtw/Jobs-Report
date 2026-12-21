-- Draft only. Apply together with the reviewed application release, never to the
-- existing live app before its replacement is ready. Test before production.
begin;
do $$ begin
  if to_regprocedure('public.can_write_in_current_mode(uuid,text)') is null
     or to_regprocedure('public.can_create_due_to_billing(uuid)') is null
     or to_regprocedure('public.jr2_worker_projects(uuid)') is null
     or to_regprocedure('public.jr2_worker_clients(uuid)') is null
     or to_regprocedure('public.jr2_worker_reports(uuid,date,date)') is null
     or to_regprocedure('public.jr2_worker_directory(uuid)') is null
     or to_regprocedure('public.jr2_worker_save_report(uuid,jsonb,jsonb,jsonb)') is null
     or to_regprocedure('public.jr2_save_report_with_extras(uuid,uuid,jsonb,jsonb,jsonb,jsonb)') is null
     or to_regclass('public.jr2_report_extra_financials') is null then
    raise exception 'Required safeguards or new report functions are missing';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='jr2_extra_private' and p.proname='worker_save_report'
      and position('can_write_in_current_mode' in pg_get_functiondef(p.oid))>0
      and position('can_create_due_to_billing' in pg_get_functiondef(p.oid))>0
  ) or not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='jr2_extra_private' and p.proname='jr2_save_report_with_extras'
      and position('can_write_in_current_mode' in pg_get_functiondef(p.oid))>0
      and position('can_create_due_to_billing' in pg_get_functiondef(p.oid))>0
  ) then raise exception 'Report guards are missing'; end if;
end $$;
alter table public.project_worker_compensations
  drop constraint project_worker_compensations_method_check;
alter table public.project_worker_compensations
  add constraint project_worker_compensations_method_check
    check (method in ('HOURLY','PER_UNIT','FIXED_PROJECT','PER_VISIT'));
alter table public.project_worker_compensations
  add constraint project_worker_compensations_visit_amount_check
    check (method <> 'PER_VISIT' or fixed_amount is not null);

-- Normal workers use the limited worker RPCs. Direct table reads and writes
-- are restricted to management; their own worker profile remains readable.
alter policy projects_select on public.projects using (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=projects.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
);
alter policy clients_select on public.clients using (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=clients.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
);
alter policy workers_select on public.workers using (
  public.is_global_superadmin() or auth_id=(select auth.uid()) or exists (
    select 1 from public.user_companies uc
    where uc.company_id=workers.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
);
alter policy "Identity: Access Reports" on public.reports using (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=reports.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
);
alter policy "Identity: Insert Reports" on public.reports with check (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=reports.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
);
alter policy "Identity: Update Reports" on public.reports using (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=reports.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
) with check (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=reports.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','supervisor','superadmin')
  )
);
alter policy "Identity: Delete Reports" on public.reports using (
  public.is_global_superadmin() or exists (
    select 1 from public.user_companies uc
    where uc.company_id=reports.company_id and uc.auth_id=(select auth.uid())
      and lower(uc.role) in ('admin','superadmin')
  )
);
commit;
