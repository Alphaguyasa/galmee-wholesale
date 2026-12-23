-- wh_sale_returns: a sale to a shop taken back, all of it or some lines (a wrong sale, goods brought back).
-- Until now a wrong sale could not be corrected: stock could be counted right, the shop's debt could not.
--
-- * The sale and its receipt never change. A return is its own row on its own day, with a reason and who did it, and it
--   is never edited or deleted. Owner and managers only: a debt shrinks or money leaves the drawer.
-- * Never more than was sold and not yet brought back, line by line, at the price of the sale.
-- * Money: what the shop still owes from that sale is taken off its debt first; only the rest is paid back, by the
--   method given. A shop that has paid everything gets money, one that never paid gets none.
-- * Stock: back to the deliveries that sale took it from. Goods that cannot be sold again (burst sack, wet carton) are
--   returned without going back on the shelf.
-- * Safe to repeat with the same client_ref. Takes the same per-shop lock as wh_record_credit_sale.
-- Reports: wh_returns_by_day() gives what was paid back and taken off debts, per day, method and person. wh_daily_cash
-- stays as it is (what was sold and collected); the app subtracts. wh_owner_summary's money is net of it.
-- The debt reduction is a 'repayment' row in credit_ledger with ref_table 'wh_sale_returns', so balances, ageing, grades
-- and statements are right without a change; wh_customer_statement already carries ref_table.

create table public.wh_sale_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  customer_id uuid references public.customers(id),
  reason text not null check (char_length(btrim(reason)) between 3 and 200),
  total numeric(14,2) not null check (total > 0),
  off_debt numeric(14,2) not null default 0 check (off_debt >= 0),
  money_back numeric(14,2) not null default 0 check (money_back >= 0),
  method public.pay_method,
  client_ref uuid not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tenant_id, client_ref),
  check (off_debt + money_back = total),
  check ((money_back > 0) = (method is not null)),
  check (off_debt = 0 or customer_id is not null)
);
create table public.wh_sale_return_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  return_id uuid not null references public.wh_sale_returns(id) on delete cascade,
  sale_line_id uuid not null references public.sale_lines(id) on delete cascade,
  item_id uuid not null references public.items(id),
  qty numeric not null check (qty > 0),
  price numeric not null check (price >= 0),
  restocked boolean not null,
  unique (return_id, sale_line_id)
);
create index wh_sale_returns_day_idx on public.wh_sale_returns (tenant_id, created_at);
create index wh_sale_returns_sale_idx on public.wh_sale_returns (sale_id);
create index wh_sale_returns_customer_idx on public.wh_sale_returns (customer_id) where customer_id is not null;
create index wh_sale_return_lines_tenant_idx on public.wh_sale_return_lines (tenant_id);
create index wh_sale_return_lines_line_idx on public.wh_sale_return_lines (sale_line_id);
create index wh_sale_return_lines_item_idx on public.wh_sale_return_lines (item_id);

alter table public.wh_sale_returns enable row level security;
alter table public.wh_sale_return_lines enable row level security;
revoke all on public.wh_sale_returns, public.wh_sale_return_lines from anon;
revoke insert, update, delete, truncate on public.wh_sale_returns, public.wh_sale_return_lines from authenticated;
grant select on public.wh_sale_returns, public.wh_sale_return_lines to authenticated;
create policy wh_sale_returns_sel on public.wh_sale_returns for select to authenticated using (tenant_id = (select private.current_tenant()));
create policy wh_sale_return_lines_sel on public.wh_sale_return_lines for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.wh_return_sale(p_sale uuid, p_lines jsonb, p_reason text, p_method public.pay_method, p_restock boolean, p_client_ref uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_sale sales%rowtype;
  v_old wh_sale_returns%rowtype;
  v_return uuid;
  v_total numeric := 0;
  v_debt numeric := 0;
  v_balance numeric;
  v_money numeric;
  v_need numeric;
  v_take numeric;
  v_rows int;
  l record;
  b record;
begin
  if private.current_app_role() not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_client_ref is null then raise exception 'client_ref_required' using errcode = '22023'; end if;
  if p_restock is null then raise exception 'restock_required' using errcode = '22023'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) not between 3 and 200 then raise exception 'reason_required' using errcode = '22023'; end if;

  select * into v_sale from sales where id = p_sale and tenant_id = v_tenant for update;
  if not found then raise exception 'sale_not_found' using errcode = 'P0002'; end if;
  select * into v_old from wh_sale_returns where tenant_id = v_tenant and client_ref = p_client_ref;
  if found then return jsonb_build_object('return_id', v_old.id, 'total', v_old.total, 'off_debt', v_old.off_debt, 'money_back', v_old.money_back); end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'bad_lines' using errcode = '22023'; end if;
  begin
    select count(*), count(distinct r.line_id) into v_rows, v_need from jsonb_to_recordset(p_lines) as r(line_id uuid, qty numeric) where r.line_id is not null and r.qty > 0;
  exception when others then raise exception 'bad_lines' using errcode = '22023'; end;
  if v_rows <> jsonb_array_length(p_lines) or v_need <> v_rows then raise exception 'bad_lines' using errcode = '22023'; end if;

  for l in
    select r.line_id, r.qty, sl.price, sl.qty - coalesce((select sum(x.qty) from wh_sale_return_lines x where x.sale_line_id = sl.id), 0) as open
      from jsonb_to_recordset(p_lines) as r(line_id uuid, qty numeric)
      left join sale_lines sl on sl.id = r.line_id and sl.sale_id = p_sale and sl.tenant_id = v_tenant
  loop
    if l.price is null then raise exception 'line_not_found' using errcode = 'P0002'; end if;
    if l.qty > l.open then raise exception 'more_than_sold' using errcode = '22023', detail = l.open::text; end if;
    v_total := v_total + l.qty * l.price;
  end loop;
  v_total := round(v_total, 2);
  if v_total <= 0 then raise exception 'bad_lines' using errcode = '22023'; end if;

  -- What is still owed from this very sale comes off the debt first (never below what the customer owes in all).
  if v_sale.customer_id is not null and v_sale.total > v_sale.paid then
    perform pg_advisory_xact_lock(hashtextextended('wh_credit:' || v_sale.customer_id::text, 0));
    perform 1 from customers where id = v_sale.customer_id for update;
    select coalesce(sum(case when g.type = 'debt' then g.amount else -g.amount end), 0) into v_balance
      from credit_ledger g where g.customer_id = v_sale.customer_id and g.tenant_id = v_tenant;
    v_debt := round(greatest(least(v_total, v_balance,
      v_sale.total - v_sale.paid - coalesce((select sum(o.off_debt) from wh_sale_returns o where o.sale_id = p_sale), 0)), 0), 2);
  end if;
  v_money := v_total - v_debt;
  if v_money > 0 and p_method is null then raise exception 'method_required' using errcode = '22023', detail = v_money::text; end if;

  insert into wh_sale_returns (tenant_id, sale_id, customer_id, reason, total, off_debt, money_back, method, client_ref, created_by)
  values (v_tenant, p_sale, v_sale.customer_id, btrim(p_reason), v_total, v_debt, v_money, case when v_money > 0 then p_method end, p_client_ref, auth.uid())
  returning id into v_return;
  insert into wh_sale_return_lines (tenant_id, return_id, sale_line_id, item_id, qty, price, restocked)
  select v_tenant, v_return, sl.id, sl.item_id, r.qty, sl.price, p_restock
    from jsonb_to_recordset(p_lines) as r(line_id uuid, qty numeric) join sale_lines sl on sl.id = r.line_id;
  if v_debt > 0 then
    insert into credit_ledger (tenant_id, customer_id, type, amount, note, ref_table, ref_id)
    values (v_tenant, v_sale.customer_id, 'repayment', v_debt, 'return', 'wh_sale_returns', v_return);
  end if;

  if p_restock then
    for l in select rl.item_id, sum(rl.qty) as qty from wh_sale_return_lines rl where rl.return_id = v_return group by rl.item_id loop
      v_need := l.qty;
      for b in
        select sb.id,
               (select sum(m.qty) from stock_movements m where m.batch_id = sb.id and m.ref_table = 'sales' and m.ref_id = p_sale and m.type = 'out')
               - coalesce((select sum(m.qty) from stock_movements m join wh_sale_returns o on o.id = m.ref_id
                           where m.batch_id = sb.id and m.ref_table = 'wh_sale_returns' and m.type = 'in' and o.sale_id = p_sale), 0) as open
          from stock_batches sb
         where sb.tenant_id = v_tenant and sb.item_id = l.item_id and (sb.expiry_date is null or sb.expiry_date >= v_today)
           and exists (select 1 from stock_movements m where m.batch_id = sb.id and m.ref_table = 'sales' and m.ref_id = p_sale and m.type = 'out')
         order by sb.expiry_date nulls last, sb.received_at
         for update of sb
      loop
        exit when v_need <= 0;
        v_take := least(b.open, v_need);
        continue when v_take <= 0;
        update stock_batches set qty = qty + v_take where id = b.id;
        insert into stock_movements (tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id)
        values (v_tenant, l.item_id, b.id, 'in', v_take, 'return', 'wh_sale_returns', v_return);
        v_need := v_need - v_take;
      end loop;
      if v_need > 0 then raise exception 'batch_expired' using errcode = '22023'; end if;
    end loop;
  end if;
  return jsonb_build_object('return_id', v_return, 'total', v_total, 'off_debt', v_debt, 'money_back', v_money);
end $$;

create function public.wh_return_sale(p_sale uuid, p_lines jsonb, p_reason text, p_restock boolean, p_client_ref uuid, p_method public.pay_method default null)
returns jsonb language sql security invoker set search_path = public, private as
$$ select private.wh_return_sale(p_sale, p_lines, p_reason, p_method, p_restock, p_client_ref) $$;

-- What was given back, per Addis day, method and person. method is null for what only came off a debt.
create function public.wh_returns_by_day(p_from date, p_to date)
returns table (day date, method text, staff_id uuid, staff_name text, returns_count bigint, returned numeric, off_debt numeric, money_back numeric)
language plpgsql stable security invoker set search_path = public, private as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'bad_range'; end if;
  return query
  select (r.created_at at time zone 'Africa/Addis_Ababa')::date, r.method::text, r.created_by, coalesce(max(p.full_name), ''),
         count(*), sum(r.total)::numeric(14,2), sum(r.off_debt)::numeric(14,2), sum(r.money_back)::numeric(14,2)
    from wh_sale_returns r
    left join profiles p on p.user_id = r.created_by and p.tenant_id = r.tenant_id
   where r.tenant_id = private.current_tenant()
     and r.created_at >= (p_from::timestamp at time zone 'Africa/Addis_Ababa')
     and r.created_at < ((p_to + 1)::timestamp at time zone 'Africa/Addis_Ababa')
   group by 1, 2, 3
   order by 1, 2, 4;
end $$;

revoke all on function private.wh_return_sale(uuid, jsonb, text, public.pay_method, boolean, uuid) from public, anon;
revoke all on function public.wh_return_sale(uuid, jsonb, text, boolean, uuid, public.pay_method) from public, anon;
revoke all on function public.wh_returns_by_day(date, date) from public, anon;
grant execute on function private.wh_return_sale(uuid, jsonb, text, public.pay_method, boolean, uuid) to authenticated;
grant execute on function public.wh_return_sale(uuid, jsonb, text, boolean, uuid, public.pay_method) to authenticated;
grant execute on function public.wh_returns_by_day(date, date) to authenticated;

-- As before (20261116103000_wh_owner_summary), with cash, Telebirr and other money net of what was given back today, and
-- extra.returns_count / returns_total. sales_total stays what was sold, repaid_total what shops paid.
create or replace view public.wh_owner_summary with (security_invoker = true) as
with bounds as (
  select d as day,
         (d::timestamp at time zone 'Africa/Addis_Ababa') as t0,
         ((d + 1)::timestamp at time zone 'Africa/Addis_Ababa') as t1
  from (select (now() at time zone 'Africa/Addis_Ababa')::date as d) x
)
select
  t.id as tenant_id,
  b.day,
  coalesce(s.n, 0)::integer as tx_count,
  coalesce(s.total, 0)::numeric(14,2) as sales_total,
  (coalesce(p.cash, 0) - coalesce(rt.cash, 0))::numeric(14,2) as cash_total,
  coalesce(s.credit, 0)::numeric(14,2) as credit_total,
  coalesce(o.owed, 0)::numeric(14,2) as owed_total,
  coalesce(a.late, 0)::integer as attention_count,
  jsonb_build_object(
    'telebirr_total', (coalesce(p.telebirr, 0) - coalesce(rt.telebirr, 0))::numeric(14,2),
    'other_total', (coalesce(p.other, 0) - coalesce(rt.other, 0))::numeric(14,2),
    'repaid_total', coalesce(p.repaid, 0)::numeric(14,2),
    'debtors', coalesce(o.debtors, 0),
    'over_60_total', coalesce(a.late_total, 0)::numeric(14,2),
    'low_stock_count', coalesce(st.low, 0),
    'override_count', coalesce(ov.n, 0),
    'returns_count', coalesce(rt.n, 0),
    'returns_total', coalesce(rt.total, 0)::numeric(14,2)
  ) as extra
from public.tenants t
cross join bounds b
left join lateral (
  select count(*) as n, sum(sa.total) as total, sum(greatest(sa.total - sa.paid, 0)) as credit
  from public.sales sa
  where sa.tenant_id = t.id and sa.created_at >= b.t0 and sa.created_at < b.t1
) s on true
left join lateral (
  select sum(pa.amount) filter (where pa.method = 'cash') as cash,
         sum(pa.amount) filter (where pa.method = 'telebirr') as telebirr,
         sum(pa.amount) filter (where pa.method not in ('cash', 'telebirr')) as other,
         sum(pa.amount) filter (where pa.ref_table is null) as repaid
  from public.payments pa
  where pa.tenant_id = t.id and pa.created_at >= b.t0 and pa.created_at < b.t1
    and (pa.ref_table = 'sales' or (pa.ref_table is null and pa.customer_id is not null))
) p on true
left join lateral (
  select sum(cb.balance) filter (where cb.balance > 0) as owed,
         count(*) filter (where cb.balance > 0) as debtors
  from public.customer_balances cb
  where cb.tenant_id = t.id
) o on true
left join lateral (
  select count(*) filter (where ag.days_over_60 > 0) as late, sum(ag.days_over_60) as late_total
  from public.wh_customer_ageing ag
  where ag.tenant_id = t.id
) a on true
left join lateral (
  select count(*) filter (where ist.qty_on_hand <= ist.reorder_level) as low
  from public.item_stock ist
  where ist.tenant_id = t.id
) st on true
left join lateral (
  select count(*) as n
  from public.wh_credit_overrides co
  where co.tenant_id = t.id and co.created_at >= b.t0 and co.created_at < b.t1
) ov on true
left join lateral (
  select count(*) as n, sum(sr.total) as total,
         sum(sr.money_back) filter (where sr.method = 'cash') as cash,
         sum(sr.money_back) filter (where sr.method = 'telebirr') as telebirr,
         sum(sr.money_back) filter (where sr.method not in ('cash', 'telebirr')) as other
  from public.wh_sale_returns sr
  where sr.tenant_id = t.id and sr.created_at >= b.t0 and sr.created_at < b.t1
) rt on true
where t.vertical = 'wholesale';


-- An unpaid or held business cannot record returns either (core_bill_03).
do $$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
end $$;
