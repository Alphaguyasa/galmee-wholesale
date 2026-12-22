-- wh_opening_balances: type a shop's opening balance (what it already owed in the old notebook) one entry at a
-- time: name -> phone -> balance -> next (W4 step 8, kit QuickAddLoop). Owners and managers only.
--   * finds the shop by phone (07/09 number, any stored format), else by exact name among shops without a phone;
--     two shops with that name -> duplicate_name; none -> a new shop is created (with the phone, if given);
--   * adds one 'debt' row to the core credit ledger (note "Opening balance", ref_table wh_opening_balances);
--   * idempotent on client_ref: the same entry sent twice (retry, flaky network) is added once.
-- Opening balances are not "real" lending history: the pays-back grade ignores them, like notebook imports.

create table if not exists public.wh_opening_balances (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0 and amount <= 10000000),
  client_ref text not null check (length(client_ref) between 8 and 80),
  created_customer boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tenant_id, client_ref)
);
create index if not exists wh_opening_balances_customer_idx on public.wh_opening_balances (customer_id);
alter table public.wh_opening_balances enable row level security;
drop policy if exists wh_opening_balances_select on public.wh_opening_balances;
create policy wh_opening_balances_select on public.wh_opening_balances
  for select to authenticated using (tenant_id = (select private.current_tenant()));
revoke all on public.wh_opening_balances from anon;
revoke insert, update, delete, truncate on public.wh_opening_balances from authenticated;
grant select on public.wh_opening_balances to authenticated;

create or replace function private.wh_add_opening_balance(p_name text, p_phone text, p_amount_santim bigint, p_client_ref text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_local text;
  v_cust uuid;
  v_n int;
  v_created boolean := false;
  v_id uuid;
  v_prev public.wh_opening_balances;
  v_result jsonb;
begin
  if private.current_app_role() not in ('owner','manager') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_client_ref is null or length(p_client_ref) not between 8 and 80 then
    raise exception 'bad_client_ref' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('wh_opening:' || v_tenant::text, 0));
  select * into v_prev from public.wh_opening_balances o where o.tenant_id = v_tenant and o.client_ref = p_client_ref;
  if found then
    return jsonb_build_object('customer_id', v_prev.customer_id, 'created', v_prev.created_customer, 'replay', true);
  end if;

  if v_name = '' or length(v_name) > 80 or v_name ~ '[<>[:cntrl:]]' then
    raise exception 'bad_name' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^251[79][0-9]{8}$' then
    raise exception 'bad_phone' using errcode = '22023';
  end if;
  if p_amount_santim is null or p_amount_santim < 1 or p_amount_santim > 1000000000 then
    raise exception 'bad_amount' using errcode = '22023';
  end if;
  v_local := case when v_phone is null then null else '0' || substr(v_phone, 4) end;

  if v_local is not null then
    select c.id into v_cust from public.customers c
     where c.tenant_id = v_tenant and c.phone is not null
       and regexp_replace(c.phone, '[^0-9]', '', 'g') in (v_local, v_phone)
     order by (lower(c.name) = lower(v_name)) desc, c.created_at, c.id limit 1;
  end if;
  if v_cust is null then
    select count(*), min(c.id::text)::uuid into v_n, v_cust from public.customers c
     where c.tenant_id = v_tenant and lower(btrim(c.name)) = lower(v_name)
       and (v_local is null or c.phone is null or btrim(c.phone) = '');
    if v_n > 1 then raise exception 'duplicate_name' using errcode = '22023'; end if;
    if v_n = 1 and v_local is not null then
      update public.customers c set phone = v_local where c.id = v_cust and (c.phone is null or btrim(c.phone) = '');
    end if;
  end if;
  if v_cust is null then
    insert into public.customers(tenant_id, name, phone) values (v_tenant, v_name, v_local) returning id into v_cust;
    v_created := true;
  end if;

  insert into public.wh_opening_balances(tenant_id, customer_id, amount, client_ref, created_customer, created_by)
    values (v_tenant, v_cust, round(p_amount_santim::numeric / 100, 2), p_client_ref, v_created, auth.uid())
    returning id into v_id;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, note, ref_table, ref_id, user_id)
    values (v_tenant, v_cust, 'debt', round(p_amount_santim::numeric / 100, 2), 'Opening balance',
            'wh_opening_balances', v_id, auth.uid());
  v_result := jsonb_build_object('customer_id', v_cust, 'created', v_created, 'replay', false);
  insert into public.audit_log(tenant_id, user_id, action, table_name, row_id, after)
    values (v_tenant, auth.uid(), 'wh_add_opening_balance', 'wh_opening_balances', v_id,
            v_result || jsonb_build_object('amount_santim', p_amount_santim));
  return v_result;
end $$;
revoke all on function private.wh_add_opening_balance(text, text, bigint, text) from public, anon;
grant execute on function private.wh_add_opening_balance(text, text, bigint, text) to authenticated;

create or replace function public.wh_add_opening_balance(p_name text, p_phone text, p_amount_santim bigint, p_client_ref text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.wh_add_opening_balance(p_name, p_phone, p_amount_santim, p_client_ref) $$;
revoke all on function public.wh_add_opening_balance(text, text, bigint, text) from public, anon;
grant execute on function public.wh_add_opening_balance(text, text, bigint, text) to authenticated;

-- The pays-back grade skips typed opening balances too (same as notebook imports). Only the real_row line changes.
create or replace function private.wh_grade_inputs(p_customer uuid, p_today date)
 returns table(cycles integer, on_time_ratio numeric, max_days_late integer, overdue_days integer)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_tenant uuid;
  v_live timestamptz;
  v_from date := p_today - 365;
  q_left numeric[] := '{}';
  q_due date[] := '{}';
  q_real boolean[] := '{}';
  v_balance numeric := 0;
  v_episode_real boolean := false;
  v_cycles integer := 0;
  v_reps integer := 0;
  v_on_time integer := 0;
  v_max_late integer := 0;
  v_day date;
  v_left numeric;
  v_take numeric;
  r record;
begin
  select c.tenant_id, t.created_at into v_tenant, v_live
    from public.customers c join public.tenants t on t.id = c.tenant_id where c.id = p_customer;
  if v_tenant is null then return; end if;

  for r in
    select l.type, l.amount, l.due_date, l.created_at,
           (l.created_at >= v_live and coalesce(l.ref_table, '') not in ('import_drafts', 'wh_opening_balances')) as real_row
      from public.credit_ledger l
     where l.customer_id = p_customer and l.tenant_id = v_tenant
       and (l.created_at at time zone 'Africa/Addis_Ababa')::date <= p_today
     order by l.created_at, l.id
  loop
    v_day := (r.created_at at time zone 'Africa/Addis_Ababa')::date;
    if r.type = 'debt' then
      q_left := q_left || r.amount;
      q_due := q_due || coalesce(r.due_date, v_day + 30);
      q_real := q_real || r.real_row;
      v_balance := v_balance + r.amount;
      v_episode_real := v_episode_real or r.real_row;
    elsif r.type = 'repayment' then
      if r.real_row and v_day >= v_from and coalesce(array_length(q_left, 1), 0) > 0 and q_real[1] then
        v_reps := v_reps + 1;
        if q_due[1] >= v_day then v_on_time := v_on_time + 1; end if;
      end if;
      v_left := r.amount;
      while v_left > 0 and coalesce(array_length(q_left, 1), 0) > 0 loop
        v_take := least(v_left, q_left[1]);
        q_left[1] := q_left[1] - v_take;
        v_left := v_left - v_take;
        if q_left[1] <= 0 then
          if q_real[1] and v_day >= v_from then v_max_late := greatest(v_max_late, v_day - q_due[1]); end if;
          q_left := q_left[2:]; q_due := q_due[2:]; q_real := q_real[2:];
        end if;
      end loop;
      v_balance := v_balance - r.amount;
      if v_balance <= 0 then
        if v_episode_real and v_day >= v_from then v_cycles := v_cycles + 1; end if;
        v_episode_real := false;
        v_balance := greatest(v_balance, 0);
      end if;
    end if;
  end loop;

  cycles := v_cycles;
  on_time_ratio := case when v_reps > 0 then round(v_on_time::numeric / v_reps, 3) end;
  max_days_late := v_max_late;
  overdue_days := case when coalesce(array_length(q_due, 1), 0) > 0 then greatest(0, p_today - q_due[1]) else 0 end;
  return next;
end $function$;
