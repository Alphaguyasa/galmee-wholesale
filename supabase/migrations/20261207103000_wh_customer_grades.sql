-- ዱቤ trust grade per shop (WH2 step 1). A lens on this business's own credit book only.
-- Grade from the shop's own history over the last 365 days (rows after the business went live, imported opening
-- balances never count as history):
--   N  fewer than 3 completed credit cycles (debt went back to zero)
--   A  on-time share >= 0.9, nothing overdue now, never more than 15 days late
--   B  on-time share >= 0.6, overdue now at most 30 days
--   C  everything else
-- A debt is due on its due_date, or 30 days after it was given when there is none. Repayments pay the oldest debt
-- first. A repayment is on time when no open debt was past due on that day.
-- The grade never blocks a sale; it is cached per shop, refreshed nightly and after a repayment.

create table public.wh_customer_grade_cache (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  grade text not null check (grade in ('A', 'B', 'C', 'N')),
  cycles integer not null,
  on_time_ratio numeric(4, 3),
  max_days_late integer not null,
  overdue_days integer not null,
  computed_at timestamptz not null default now()
);
create index wh_customer_grade_cache_tenant_idx on public.wh_customer_grade_cache (tenant_id, grade);

alter table public.wh_customer_grade_cache enable row level security;
create policy wh_customer_grade_cache_sel on public.wh_customer_grade_cache for select to authenticated
  using (tenant_id = (select private.current_tenant()));
revoke all on public.wh_customer_grade_cache from anon, authenticated;
grant select on public.wh_customer_grade_cache to authenticated;

-- Works out one shop's grade inputs. Not callable by app users.
create or replace function private.wh_grade_inputs(p_customer uuid, p_today date)
returns table (cycles integer, on_time_ratio numeric, max_days_late integer, overdue_days integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_live timestamptz;
  v_from date := p_today - 365;
  -- open debts, oldest first: parallel arrays (remaining amount, due date, counts as history)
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
           (l.created_at >= v_live and coalesce(l.ref_table, '') <> 'import_drafts') as real_row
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
end $$;

create or replace function private.wh_grade_letter(p_cycles integer, p_ratio numeric, p_max_late integer, p_overdue integer)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_cycles < 3 then 'N'
    when coalesce(p_ratio, 0) >= 0.9 and p_overdue = 0 and p_max_late <= 15 then 'A'
    when coalesce(p_ratio, 0) >= 0.6 and p_overdue <= 30 then 'B'
    else 'C'
  end
$$;

create or replace function private.wh_store_grade(p_customer uuid, p_today date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  g record;
  v_tenant uuid;
  v_grade text;
begin
  select tenant_id into v_tenant from public.customers where id = p_customer;
  if v_tenant is null then return null; end if;
  select * into g from private.wh_grade_inputs(p_customer, p_today);
  v_grade := private.wh_grade_letter(coalesce(g.cycles, 0), g.on_time_ratio, coalesce(g.max_days_late, 0), coalesce(g.overdue_days, 0));
  insert into public.wh_customer_grade_cache as c (customer_id, tenant_id, grade, cycles, on_time_ratio, max_days_late, overdue_days, computed_at)
    values (p_customer, v_tenant, v_grade, coalesce(g.cycles, 0), g.on_time_ratio, coalesce(g.max_days_late, 0), coalesce(g.overdue_days, 0), now())
  on conflict (customer_id) do update set
    grade = excluded.grade, cycles = excluded.cycles, on_time_ratio = excluded.on_time_ratio,
    max_days_late = excluded.max_days_late, overdue_days = excluded.overdue_days, computed_at = excluded.computed_at;
  return v_grade;
end $$;

-- Nightly: every shop of every wholesale business. Not callable by app users.
create or replace function private.wh_refresh_all_grades(p_today date default (now() at time zone 'Africa/Addis_Ababa')::date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer := 0;
  r record;
begin
  for r in
    select c.id from public.customers c join public.tenants t on t.id = c.tenant_id where t.vertical = 'wholesale'
  loop
    perform private.wh_store_grade(r.id, p_today);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- App entry: any active member refreshes one shop of their own business (after a repayment).
create or replace function public.wh_refresh_grade(p_customer uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := private.current_tenant();
begin
  if v_tenant is null then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.customers where id = p_customer and tenant_id = v_tenant) then
    raise exception 'customer_not_found';
  end if;
  return private.wh_store_grade(p_customer, (now() at time zone 'Africa/Addis_Ababa')::date);
end $$;

revoke all on function private.wh_grade_inputs(uuid, date) from public, anon, authenticated;
revoke all on function private.wh_grade_letter(integer, numeric, integer, integer) from public, anon, authenticated;
revoke all on function private.wh_store_grade(uuid, date) from public, anon, authenticated;
revoke all on function private.wh_refresh_all_grades(date) from public, anon, authenticated;
revoke all on function public.wh_refresh_grade(uuid) from public, anon;
grant execute on function public.wh_refresh_grade(uuid) to authenticated;

-- 00:30 Addis Ababa every night.
select cron.schedule('galmee-wh-grades', '30 21 * * *', 'select private.wh_refresh_all_grades()');
