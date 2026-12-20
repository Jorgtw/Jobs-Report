-- Run in a transaction against the test project, then roll back.
select set_config('request.jwt.claim.sub',(select uc.auth_id::text from public.reports r join public.user_companies uc on uc.company_id=r.company_id where uc.role='admin' and uc.auth_id is not null limit 1),true);
select set_config('jrtest.company',(select uc.company_id::text from public.user_companies uc where uc.auth_id=auth.uid() and uc.role='admin' limit 1),true);
update public.user_companies set role='operator' where auth_id=auth.uid() and company_id=current_setting('jrtest.company')::uuid;
set local role authenticated;
do $$ declare directory jsonb; begin
 directory:=public.jr2_worker_directory(current_setting('jrtest.company')::uuid);
 if jsonb_array_length(directory)<1 then raise exception 'directory empty'; end if;
 if exists(select 1 from jsonb_array_elements(directory) w where w ? 'hourly_rate' or w ? 'email' or w ? 'phone' or w ? 'auth_id') then raise exception 'directory leaks private fields'; end if;
 begin perform public.jr2_worker_directory('00000000-0000-4000-8000-000000000001'::uuid); raise exception 'cross-company directory allowed'; exception when insufficient_privilege then null; end;
end $$;
