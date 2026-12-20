-- Test project only. This is a draft until the worker workflow and atomic save are complete.
create table public.jr2_report_extras (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  description text not null check (length(btrim(description)) between 1 and 2000),
  pricing text not null check (pricing in ('FIXED', 'HOURLY')),
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED')),
  unique (id, company_id)
);

create table public.jr2_report_extra_workers (
  extra_id uuid not null,
  company_id uuid not null,
  worker_id uuid not null references public.workers(id),
  hours numeric(10,2) not null check (hours >= 0 and hours <= 10000),
  primary key (extra_id, worker_id),
  foreign key (extra_id, company_id) references public.jr2_report_extras(id, company_id) on delete cascade
);

-- Customer prices and worker compensation never live in the worker-visible records.
create table public.jr2_report_extra_financials (
  extra_id uuid primary key,
  company_id uuid not null,
  fixed_price numeric(14,2) check (fixed_price >= 0),
  hourly_price numeric(14,2) check (hourly_price >= 0),
  foreign key (extra_id, company_id) references public.jr2_report_extras(id, company_id) on delete cascade
);

create table public.jr2_report_extra_worker_pay (
  extra_id uuid not null,
  worker_id uuid not null,
  amount numeric(14,2) not null check (amount >= 0),
  primary key (extra_id, worker_id),
  foreign key (extra_id, worker_id) references public.jr2_report_extra_workers(extra_id, worker_id) on delete cascade
);

alter table public.jr2_report_extras enable row level security;
alter table public.jr2_report_extra_workers enable row level security;
alter table public.jr2_report_extra_financials enable row level security;
alter table public.jr2_report_extra_worker_pay enable row level security;
revoke all on public.jr2_report_extras, public.jr2_report_extra_workers, public.jr2_report_extra_financials, public.jr2_report_extra_worker_pay from public, anon, authenticated;
grant select on public.jr2_report_extras, public.jr2_report_extra_workers, public.jr2_report_extra_financials, public.jr2_report_extra_worker_pay to authenticated;

-- Restricted to managers while the worker access model is being completed.
create policy manager_extra on public.jr2_report_extras for all to authenticated
  using (exists(select 1 from public.user_companies uc where uc.company_id=jr2_report_extras.company_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')))
  with check (exists(select 1 from public.user_companies uc join public.reports r on r.company_id=uc.company_id where uc.company_id=jr2_report_extras.company_id and r.id=jr2_report_extras.report_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')));
create policy manager_extra_worker on public.jr2_report_extra_workers for all to authenticated
  using (exists(select 1 from public.user_companies uc where uc.company_id=jr2_report_extra_workers.company_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')))
  with check (exists(select 1 from public.user_companies uc join public.workers w on w.company_id=uc.company_id where uc.company_id=jr2_report_extra_workers.company_id and w.id=jr2_report_extra_workers.worker_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')));
create policy manager_extra_financials on public.jr2_report_extra_financials for all to authenticated
  using (exists(select 1 from public.user_companies uc where uc.company_id=jr2_report_extra_financials.company_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')))
  with check (exists(select 1 from public.user_companies uc where uc.company_id=jr2_report_extra_financials.company_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')));
create policy manager_extra_worker_pay on public.jr2_report_extra_worker_pay for all to authenticated
  using (exists(select 1 from public.jr2_report_extras e join public.user_companies uc on uc.company_id=e.company_id where e.id=jr2_report_extra_worker_pay.extra_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')))
  with check (exists(select 1 from public.jr2_report_extras e join public.user_companies uc on uc.company_id=e.company_id where e.id=jr2_report_extra_worker_pay.extra_id and uc.auth_id=(select auth.uid()) and uc.role in ('admin','supervisor','superadmin')));

-- Calling the existing report save and saving its extras in one transaction means
-- a failure in either part rolls back the entire report, not only the extras.
create function public.jr2_save_report_with_extras(
  p_report_id uuid, p_company_id uuid, p_report jsonb,
  p_expenses jsonb, p_workers jsonb, p_extras jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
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
      and uc.role in ('admin','supervisor','superadmin')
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
end $$;
revoke all on function public.jr2_save_report_with_extras(uuid,uuid,jsonb,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.jr2_save_report_with_extras(uuid,uuid,jsonb,jsonb,jsonb,jsonb) to authenticated;

-- Keep the elevated implementation out of the exposed REST schema. The public
-- entry point runs with caller permissions; the private function still checks
-- the user's company and role before doing any work.
create schema jr2_extra_private;
revoke all on schema jr2_extra_private from public, anon, authenticated;
grant usage on schema jr2_extra_private to authenticated;
alter function public.jr2_save_report_with_extras(uuid,uuid,jsonb,jsonb,jsonb,jsonb) set schema jr2_extra_private;
create function public.jr2_save_report_with_extras(
  p_report_id uuid, p_company_id uuid, p_report jsonb,
  p_expenses jsonb, p_workers jsonb, p_extras jsonb
) returns jsonb language sql security invoker set search_path = public, pg_temp as $$
  select jr2_extra_private.jr2_save_report_with_extras(p_report_id,p_company_id,p_report,p_expenses,p_workers,p_extras)
$$;
revoke all on function public.jr2_save_report_with_extras(uuid,uuid,jsonb,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.jr2_save_report_with_extras(uuid,uuid,jsonb,jsonb,jsonb,jsonb) to authenticated;
