-- wh_demo_reset test (W4_GROWTH build step 10). Run after 20261213160000_wh_demo_reset.sql; it RAISES so everything
-- rolls back. Uses the "Galmee Wholesale Demo" business and its owner (live: the real demo account; locally: the
-- fixture in run_local_demo_reset_test.sh). Works on a demo business that is empty or already filled.
do $$
declare v_demo uuid; v_owner uuid; v_staff uuid := gen_random_uuid(); v_other uuid; v_other_owner uuid := gen_random_uuid();
  v_fake uuid; v_fake_owner uuid := gen_random_uuid();
  r text := ''; msg text; n int; m numeric; snap1 text; snap2 text; other_ledger int; v_lensa uuid; v_yared uuid;
begin
  select t.id into v_demo from public.tenants t where t.name = 'Galmee Wholesale Demo' and t.vertical = 'wholesale' limit 1;
  select p.user_id into v_owner from public.profiles p where p.tenant_id = v_demo and p.role = 'owner' and p.active limit 1;
  insert into auth.users(id, aud, role, email) values (v_staff, 'authenticated', 'authenticated', 'whreset-s@test.invalid'),
    (v_other_owner, 'authenticated', 'authenticated', 'whreset-o@test.invalid'),
    (v_fake_owner, 'authenticated', 'authenticated', 'whreset-f@test.invalid');
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_staff, v_demo, 'Demo staff', 'staff');
  insert into public.tenants(name, vertical) values ('Tola Wholesale (real)', 'wholesale') returning id into v_other;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_other_owner, v_other, 'Real owner', 'owner');
  -- same name, other vertical: must be refused too
  insert into public.tenants(name, vertical) values ('Galmee Wholesale Demo', 'pharmacy') returning id into v_fake;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_fake_owner, v_fake, 'Fake owner', 'owner');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_other_owner, 'role', 'authenticated')::text, true);
  perform set_config('role', 'postgres', true);
  insert into public.customers(tenant_id, name) values (v_other, 'Real shop');
  insert into public.credit_ledger(tenant_id, customer_id, type, amount)
    select v_other, c.id, 'debt', 1234 from public.customers c where c.tenant_id = v_other;
  select count(*) into other_ledger from public.credit_ledger where tenant_id <> v_demo;

  -- 1. reset as the demo owner (works whether the demo business is empty or not)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  n := public.wh_demo_reset();
  r := r || 'first reset ledger rows=' || n || ' (expect 63); ';
  begin perform public.wh_load_demo_data(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'load on a filled demo=' || msg || ' (expect demo_not_empty); ';
  perform set_config('role', 'postgres', true);

  select count(*) into n from public.items where tenant_id = v_demo;
  r := r || 'items=' || n || ' (expect 60); ';
  select count(*) into n from public.wh_item_prices where tenant_id = v_demo;
  r := r || 'wholesale prices=' || n || ' (expect 60); ';
  select count(*) into n from public.customers where tenant_id = v_demo;
  r := r || 'shops=' || n || ' (expect 25); ';
  select count(*) into n from public.sales where tenant_id = v_demo;
  r := r || 'credit sales=' || n || ' (expect 45); ';
  select coalesce(sum(case when type = 'debt' then amount else -amount end), 0) into m from public.credit_ledger where tenant_id = v_demo;
  r := r || 'total owed=' || m || ' (expect 212400); ';
  select count(*) into n from public.stock_batches b where b.tenant_id = v_demo and b.qty < 0;
  r := r || 'negative stock=' || n || ' (expect 0); ';
  -- ageing: all three buckets used, through the app's own view
  perform set_config('role', 'authenticated', true);
  select count(*) filter (where days_0_30 > 0) || '/' || count(*) filter (where days_31_60 > 0) || '/' || count(*) filter (where days_over_60 > 0)
    into msg from public.wh_customer_ageing;
  r := r || 'shops with debt 0-30/31-60/60+ all >0=' || (msg !~ '(^|/)0(/|$)') || ' (expect true); ';
  select count(*) into n from public.wh_customer_ageing;
  r := r || 'shops owing=' || n || ' (expect 22); ';
  select sum(total) into m from public.wh_customer_ageing;
  r := r || 'ageing total=' || m || ' (expect 212400); ';
  perform set_config('role', 'postgres', true);
  select id into v_lensa from public.customers where tenant_id = v_demo and name = 'Lensa General Shop';
  select count(*) filter (where type = 'debt') || '/' || count(*) filter (where type = 'repayment') into msg
    from public.credit_ledger where customer_id = v_lensa;
  r := r || 'statement customer debts/repayments=' || msg || ' (expect 5/3); ';
  select (now() at time zone 'Africa/Addis_Ababa')::date - min(created_at at time zone 'Africa/Addis_Ababa')::date into n
    from public.credit_ledger where customer_id = v_lensa;
  r := r || 'statement goes back days=' || n || ' (expect 108); ';
  select c.id, (sum(case when l.type = 'debt' then l.amount else -l.amount end) > c.credit_limit)::text into v_yared, msg
    from public.customers c join public.credit_ledger l on l.customer_id = c.id
    where c.tenant_id = v_demo and c.name = 'Yared Kiosk' group by c.id, c.credit_limit;
  r := r || 'over-limit shop=' || msg || ' (expect true); ';
  select count(*) into n from public.wh_payment_promises p
    where p.tenant_id = v_demo and p.promised_on = (now() at time zone 'Africa/Addis_Ababa')::date;
  r := r || 'promises due today=' || n || ' (expect 1); ';
  select count(*) || '/' || (select count(*) from public.wh_customer_sms where tenant_id = v_demo) into msg
    from public.wh_wholesale_customers where tenant_id = v_demo;
  r := r || 'wholesale buyers/sms language set=' || msg || ' (expect 4/12); ';
  select count(*) into n from public.sales s where s.tenant_id = v_demo and s.created_at > now();
  r := r || 'sales in the future=' || n || ' (expect 0); ';

  -- 2. scribble on the demo (as a demo would), then reset again: same state
  select string_agg(c.name || '=' || b.bal, ',' order by c.name) into snap1 from public.customers c
    join (select customer_id, sum(case when type = 'debt' then amount else -amount end) bal from public.credit_ledger group by 1) b
      on b.customer_id = c.id where c.tenant_id = v_demo;
  snap1 := snap1 || '|' || (select string_agg(i.sku || ':' || b.qty, ',' order by i.sku) from public.stock_batches b join public.items i on i.id = b.item_id where b.tenant_id = v_demo);
  perform set_config('role', 'authenticated', true);
  perform public.record_repayment(v_lensa, 700, 'cash', null, 'scribble-1');
  perform set_config('role', 'postgres', true);
  insert into public.customers(tenant_id, name) values (v_demo, 'Scribble shop');
  insert into public.wh_credit_overrides(tenant_id, sale_id, customer_id, credit_limit, balance_before, new_debt)
    select v_demo, s.id, s.customer_id, 1, 1, 1 from public.sales s where s.tenant_id = v_demo and s.customer_id = v_yared limit 1;
  insert into public.wh_receipts(ref_table, ref_id, tenant_id, receipt_no)
    select 'sales', s.id, v_demo, 'WS-000001' from public.sales s where s.tenant_id = v_demo limit 1;
  insert into public.wh_customer_grade_cache(customer_id, tenant_id, grade, cycles, max_days_late, overdue_days) values (v_lensa, v_demo, 'B', 2, 3, 0);
  insert into public.payment_events(tenant_id, amount_santim, client_ref, channel, direction, occurred_at, received_by)
    values (v_demo, 70000, 'scribble-pay-0001', 'telebirr', 'in', now(), v_owner);
  perform set_config('role', 'authenticated', true);
  n := public.wh_demo_reset();
  r := r || 'second reset ledger rows=' || n || ' (expect 63); ';
  perform set_config('role', 'postgres', true);
  select string_agg(c.name || '=' || b.bal, ',' order by c.name) into snap2 from public.customers c
    join (select customer_id, sum(case when type = 'debt' then amount else -amount end) bal from public.credit_ledger group by 1) b
      on b.customer_id = c.id where c.tenant_id = v_demo;
  snap2 := snap2 || '|' || (select string_agg(i.sku || ':' || b.qty, ',' order by i.sku) from public.stock_batches b join public.items i on i.id = b.item_id where b.tenant_id = v_demo);
  r := r || 'balances and stock same after two resets=' || (snap1 is not null and snap1 = snap2) || ' (expect true); ';
  select count(*) into n from public.customers where tenant_id = v_demo and name = 'Scribble shop';
  r := r || 'scribble shop gone=' || (n = 0) || ' (expect true); ';
  select (select count(*) from public.wh_credit_overrides where tenant_id = v_demo) + (select count(*) from public.wh_receipts where tenant_id = v_demo)
       + (select count(*) from public.wh_customer_grade_cache where tenant_id = v_demo) + (select count(*) from public.payment_events where tenant_id = v_demo)
       + (select count(*) from public.payments where tenant_id = v_demo and client_ref = 'scribble-1') into n;
  r := r || 'overrides/receipts/grades/events/scribble payment left=' || n || ' (expect 0); ';
  select count(*) into n from public.profiles where tenant_id = v_demo and user_id in (v_owner, v_staff);
  r := r || 'accounts kept=' || n || ' (expect 2); ';
  select count(*) into n from public.credit_ledger where tenant_id <> v_demo;
  r := r || 'other businesses untouched=' || (n = other_ledger) || ' (expect true); ';

  -- 3. who may not
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  begin perform public.wh_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'staff=' || msg || ' (expect owner_only); ';
  perform set_config('request.jwt.claims', json_build_object('sub', v_other_owner, 'role', 'authenticated')::text, true);
  begin perform public.wh_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'real business owner reset=' || msg || ' (expect not_demo_tenant); ';
  begin perform public.wh_load_demo_data(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'real business owner load=' || msg || ' (expect not_demo_tenant); ';
  perform set_config('request.jwt.claims', json_build_object('sub', v_fake_owner, 'role', 'authenticated')::text, true);
  begin perform public.wh_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'demo name but pharmacy=' || msg || ' (expect not_demo_tenant); ';
  perform set_config('request.jwt.claims', '{}', true);
  begin perform public.wh_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'no user=' || msg || ' (expect not_signed_in); ';
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.credit_ledger where tenant_id = v_other;
  r := r || 'real business ledger=' || n || ' (expect 1); ';
  perform set_config('role', 'anon', true);
  begin perform public.wh_demo_reset(); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'anon=' || msg || ' (expect denied); ';
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS: %', r;
end $$;
