-- Test project: limited directory for communications, with no pay or contact details.
create function jr2_extra_private.worker_directory(p_company_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_worker uuid := jr2_extra_private.worker_id(p_company_id);
begin
  if v_worker is null then raise exception 'Worker access denied' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'role',w.role,'status',w.status,'company_id',w.company_id,'created_at',w.created_at) order by w.name)
    from public.workers w where w.company_id=p_company_id),'[]'::jsonb);
end $$;
revoke all on function jr2_extra_private.worker_directory(uuid) from public, anon;
grant execute on function jr2_extra_private.worker_directory(uuid) to authenticated;
create function public.jr2_worker_directory(p_company_id uuid) returns jsonb language sql security invoker set search_path=public,pg_temp as $$ select jr2_extra_private.worker_directory(p_company_id) $$;
revoke all on function public.jr2_worker_directory(uuid) from public, anon;
grant execute on function public.jr2_worker_directory(uuid) to authenticated;
