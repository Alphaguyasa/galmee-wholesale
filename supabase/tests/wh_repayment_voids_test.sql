-- Run after core_cash_02 and wh_repayment_voids; it RAISES so everything rolls back.
do $$
declare uo uuid := gen_random_uuid(); ta uuid; ca uuid; r text := ''; x record; p1 uuid; p2 uuid; before_r record; g record; g0 record;
  d date := (now() at time zone 'Africa/Addis_Ababa')::date;
  at70 timestamptz := now() - interval '70 days';
begin
  insert into auth.users(id, aud, role, email) values (uo, 'authenticated', 'authenticated', uo || '@example.invalid');
  insert into public.tenants(name, vertical, created_at) values ('Void test W', 'wholesale', now() - interval '400 days') returning id into ta;
  -- Paid up, so the write lock (core_bill_03) lets the owner write.
  insert into public.subscriptions(tenant_id, paid_until) values (ta, d + 30) on conflict (tenant_id) do update set paid_until = excluded.paid_until;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner');
  insert into public.customers(tenant_id, name) values (ta, 'Late shop') returning id into ca;
  -- Owes 10,000 since 70 days and 2,000 since 10 days; really paid 1,000 five days ago.
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id, created_at) values
    (ta, ca, 'debt', 10000, 'sales', gen_random_uuid(), at70), (ta, ca, 'debt', 2000, 'sales', gen_random_uuid(), now() - interval '10 days');
  insert into public.payments(tenant_id, customer_id, amount, method, created_at) values (ta, ca, 1000, 'cash', now() - interval '5 days') returning id into p1;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id, created_at) values (ta, ca, 'repayment', 1000, 'payments', p1, now() - interval '5 days');
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  insert into public.wh_payment_promises(tenant_id, customer_id, promised_on, amount, owed_at_promise, created_by, created_at) values (ta, ca, d + 1, 5000, 11000, uo, now() - interval '1 day');
  select * into before_r from public.wh_customer_ageing where customer_id = ca;
  select * into g0 from private.wh_grade_inputs(ca, d);
  -- Wrong: 9,000 typed for the shop next door.
  insert into public.payments(tenant_id, customer_id, amount, method) values (ta, ca, 9000, 'cash') returning id into p2;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id) values (ta, ca, 'repayment', 9000, 'payments', p2);
  select * into x from public.wh_customer_ageing where customer_id = ca;
  r := r || 'with the mistake=' || trim_scale(x.days_over_60) || '/' || trim_scale(x.total) || ' (expect 0/2000); ';
  select state into x from public.wh_promise_status where customer_id = ca;
  r := r || 'promise with the mistake=' || x.state || ' (expect kept); ';

  set local role authenticated;
  perform public.repayment_void(p2, 'Wrong customer');
  select * into x from public.wh_customer_ageing where customer_id = ca;
  r := r || 'after=' || trim_scale(x.days_0_30) || '/' || trim_scale(x.days_31_60) || '/' || trim_scale(x.days_over_60) || '/' || trim_scale(x.total) || '/' || x.oldest_days || ' (expect 2000/0/9000/11000/70); ';
  r := r || 'as if it never was=' || (x.days_over_60 = before_r.days_over_60 and x.total = before_r.total and x.oldest_days = before_r.oldest_days) || ' (expect true); ';
  select (select balance from public.customer_balances where customer_id = ca) = x.total as same into x; r := r || 'total is the balance=' || x.same || ' (expect true); ';
  select * into x from public.wh_promise_status where customer_id = ca;
  r := r || 'promise=' || x.state || '/' || trim_scale(x.paid_since) || ' (expect waiting/0); ';
  select repayments, repayment_count into x from public.wh_daily_cash(d) where method = 'cash';
  r := r || 'cash today=' || trim_scale(x.repayments) || '/' || x.repayment_count || ' (expect 0/0); ';
  select cash_total, owed_total into x from public.wh_owner_summary;
  r := r || 'owner summary=' || trim_scale(x.cash_total) || '/' || trim_scale(x.owed_total) || ' (expect 0/11000); ';
  reset role;
  select * into g from private.wh_grade_inputs(ca, d);
  r := r || 'grade as before=' || (g is not distinct from g0) || ' (expect true); ';
  raise exception 'RESULTS: %', r;
end $$;
