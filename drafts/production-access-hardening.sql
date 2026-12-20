-- Draft only. Apply together with the reviewed application release, never to the
-- existing live app before its replacement is ready. Test before production.
begin;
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
