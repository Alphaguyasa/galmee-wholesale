-- Keep the security definer bodies of the 2026-12-07 pharmacy and wholesale functions in the private schema
-- (not reachable over the API) and expose thin security invoker wrappers with the same names, arguments and
-- defaults in public (the house pattern; security advisor lint 0029). Behaviour is unchanged.

alter function public.wh_refresh_grade(uuid) set schema private;
alter function public.wh_send_statement(uuid) set schema private;

create function public.wh_refresh_grade(p_customer uuid)
returns text language sql security invoker set search_path = '' as $$
  select private.wh_refresh_grade(p_customer)
$$;
create function public.wh_send_statement(p_customer uuid)
returns integer language sql security invoker set search_path = '' as $$
  select private.wh_send_statement(p_customer)
$$;

revoke all on function private.wh_refresh_grade(uuid) from public, anon;
revoke all on function private.wh_send_statement(uuid) from public, anon;
grant execute on function private.wh_refresh_grade(uuid) to authenticated;
grant execute on function private.wh_send_statement(uuid) to authenticated;

revoke all on function public.wh_refresh_grade(uuid) from public, anon;
revoke all on function public.wh_send_statement(uuid) from public, anon;
grant execute on function public.wh_refresh_grade(uuid) to authenticated, service_role;
grant execute on function public.wh_send_statement(uuid) to authenticated, service_role;
