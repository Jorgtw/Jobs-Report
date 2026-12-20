-- Run after the draft schema inside an outer transaction that will be rolled back.
select set_config('request.jwt.claim.sub',(select uc.auth_id::text from public.reports r join public.user_companies uc on uc.company_id=r.company_id where uc.role='admin' and uc.auth_id is not null limit 1),true);
select set_config('jrtest.report',(select r.id::text from public.reports r join public.user_companies uc on uc.company_id=r.company_id where uc.auth_id=auth.uid() and uc.role='admin' limit 1),true);
select set_config('jrtest.company',(select r.company_id::text from public.reports r where r.id=current_setting('jrtest.report')::uuid),true);
set local role authenticated;
do $$ declare rr public.reports%rowtype; a jsonb; old_desc text; begin
  select * into rr from public.reports where id=current_setting('jrtest.report')::uuid; old_desc:=rr.description;
  if rr.id is null then raise exception 'Missing admin test report'; end if;
  a:=jsonb_build_array(jsonb_build_object('id','b7777777-7777-4777-8777-777777777777','description','Prova','pricing','HOURLY','status','APPROVED','hourlyPrice',200,'workers',jsonb_build_array(jsonb_build_object('workerId',rr.created_by,'hours',2,'compensation',300))));
  perform public.jr2_save_report_with_extras(rr.id,rr.company_id,'{}'::jsonb,null,null,a);
  if (select count(*) from public.jr2_report_extra_financials where hourly_price=200)<>1 or (select count(*) from public.jr2_report_extra_worker_pay where amount=300)<>1 then raise exception 'save failed'; end if;
  begin
    perform public.jr2_save_report_with_extras(rr.id,rr.company_id,'{"description":"rollback marker"}'::jsonb,null,null,jsonb_set(a,'{0,hourlyPrice}','-1'::jsonb));
    raise exception 'invalid save unexpectedly succeeded';
  exception when check_violation then null; end;
  if (select description from public.reports where id=rr.id) is distinct from old_desc then raise exception 'report was not rolled back'; end if;
  if (select count(*) from public.jr2_report_extra_financials where hourly_price=200)<>1 then raise exception 'extra was not rolled back'; end if;
  begin
    update public.jr2_report_extra_financials set hourly_price=1;
    raise exception 'direct finance write unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.user_companies set role='worker' where auth_id=auth.uid() and company_id=current_setting('jrtest.company')::uuid;
set local role authenticated;
do $$ begin
  if exists(select 1 from public.jr2_report_extra_financials) or exists(select 1 from public.jr2_report_extra_worker_pay) then raise exception 'worker sees financials'; end if;
  begin
    perform public.jr2_save_report_with_extras(current_setting('jrtest.report')::uuid,current_setting('jrtest.company')::uuid,'{}'::jsonb,null,null,'[]'::jsonb);
    raise exception 'worker save unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
