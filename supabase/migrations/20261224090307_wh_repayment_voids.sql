-- wh_repayment_voids: a repayment that was taken back (core_cash_02_repayment_void, apply that one first) did not happen for
-- the overdue list, the promises and the credit grades either.
--
-- * wh_customer_ageing: without this the money would be owed again but look new, and a shop 70 days late would leave the
--   overdue list. The wrong repayment and the line that takes it back are both left out; the total stays the balance.
-- * wh_promise_status: money that was never paid does not keep a promise.
-- * private.wh_grade_inputs: it neither counts as a repayment on time nor as a debt of that day.
-- Nothing else changes in the three; the daily cash, the owner summary and the reports are right by themselves.

create or replace view public.wh_customer_ageing
with (security_invoker = true) as
with debts as (
  select
    l.tenant_id,
    l.customer_id,
    l.amount,
    (timezone('Africa/Addis_Ababa', now())::date
      - timezone('Africa/Addis_Ababa', l.created_at)::date) as age_days,
    sum(l.amount) over (
      partition by l.customer_id
      order by l.created_at, l.id
    ) as running_debt
  from public.credit_ledger l
  where l.type = 'debt' and l.ref_table is distinct from 'repayment_voids'
),
repaid as (
  select l.customer_id, sum(l.amount) as total
  from public.credit_ledger l
  where l.type <> 'debt'
    and not (l.ref_table is not distinct from 'payments' and exists (select 1 from public.repayment_voids v where v.payment_id = l.ref_id))
  group by l.customer_id
),
open_debts as (
  select
    d.tenant_id,
    d.customer_id,
    d.age_days,
    greatest(0, least(d.amount, d.running_debt - coalesce(r.total, 0))) as outstanding
  from debts d
  left join repaid r on r.customer_id = d.customer_id
)
select
  o.tenant_id,
  o.customer_id,
  c.name,
  c.phone,
  coalesce(sum(o.outstanding) filter (where o.age_days <= 30), 0) as days_0_30,
  coalesce(sum(o.outstanding) filter (where o.age_days between 31 and 60), 0) as days_31_60,
  coalesce(sum(o.outstanding) filter (where o.age_days > 60), 0) as days_over_60,
  sum(o.outstanding) as total,
  max(o.age_days) filter (where o.outstanding > 0) as oldest_days
from open_debts o
join public.customers c on c.id = o.customer_id
group by o.tenant_id, o.customer_id, c.name, c.phone
having sum(o.outstanding) > 0;

create or replace view public.wh_promise_status
with (security_invoker = true)
as
select p.id,
       p.tenant_id,
       p.customer_id,
       c.name,
       c.phone,
       p.promised_on,
       p.amount,
       p.owed_at_promise,
       p.note,
       p.status,
       p.created_at,
       coalesce(paid.total, 0)::numeric(14, 2) as paid_since,
       coalesce(b.balance, 0)::numeric(14, 2) as owed_now,
       case
         when coalesce(paid.total, 0) >= coalesce(p.amount, p.owed_at_promise) or coalesce(b.balance, 0) <= 0 then 'kept'
         when p.status = 'replaced' then 'replaced'
         when p.promised_on < (now() at time zone 'Africa/Addis_Ababa')::date then 'broken'
         when p.promised_on = (now() at time zone 'Africa/Addis_Ababa')::date then 'due_today'
         else 'waiting'
       end as state,
       greatest((now() at time zone 'Africa/Addis_Ababa')::date - p.promised_on, 0) as days_late
from public.wh_payment_promises p
join public.customers c on c.id = p.customer_id and c.tenant_id = p.tenant_id
left join public.customer_balances b on b.customer_id = p.customer_id and b.tenant_id = p.tenant_id
left join lateral (
  select sum(pay.amount) as total
  from public.payments pay
  where pay.customer_id = p.customer_id and pay.tenant_id = p.tenant_id
    and pay.created_at >= p.created_at
    and ((pay.ref_table is null or pay.ref_table not in ('sales', 'repayment_voids')))
) paid on true;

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
       -- A repayment that was taken back and the line that takes it back never happened.
       and l.ref_table is distinct from 'repayment_voids'
       and not (l.ref_table is not distinct from 'payments' and exists (select 1 from public.repayment_voids v where v.payment_id = l.ref_id))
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
