-- Run after core_cash_02, core_pay_01/02 and wh_confirm_incoming; it RAISES so everything rolls back.
do $$
declare uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; ca uuid; cb uuid; cc uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; e1 uuid; e2 uuid; e3 uuid; e4 uuid; e5 uuid; p1 uuid; p2 uuid; r text := ''; m text; n int;
  d date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@example.invalid' from unnest(array[uo, us, ub]) u;
  insert into public.tenants(name, vertical, created_at) values ('Incoming test', 'wholesale', now() - interval '400 days') returning id into ta;
  insert into public.tenants(name, vertical, created_at) values ('Other', 'wholesale', now() - interval '400 days') returning id into tb;
  insert into public.subscriptions(tenant_id, paid_until) values (ta, d + 30), (tb, d + 30) on conflict (tenant_id) do update set paid_until = excluded.paid_until;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Clerk', 'staff'), (ub, tb, 'B', 'owner');
  insert into public.customers(tenant_id, name) values (ta, 'Shop A') returning id into ca;
  insert into public.customers(tenant_id, name) values (ta, 'Shop B') returning id into cb;
  insert into public.customers(tenant_id, name) values (ta, 'Shop C') returning id into cc;
  insert into public.sales(tenant_id, customer_id, total, paid, created_at) values (ta, ca, 1250, 0, now() - interval '5 hours') returning id into s1;
  insert into public.sales(tenant_id, customer_id, total, paid, created_at) values (ta, cb, 800, 300, now() - interval '5 hours') returning id into s2;
  insert into public.sales(tenant_id, customer_id, total, paid, created_at) values (ta, cc, 700, 0, now() - interval '5 hours') returning id into s3;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, ref_table, ref_id, created_at) values
    (ta, ca, 'debt', 1250, 'sales', s1, now() - interval '5 hours'), (ta, cb, 'debt', 500, 'sales', s2, now() - interval '5 hours'), (ta, cc, 'debt', 100, 'sales', s3, now() - interval '5 hours');
  insert into public.payment_events(tenant_id, client_ref, channel, direction, amount_santim, occurred_at, provider_txn_id, received_by) values (ta, 'event-0001', 'telebirr', 'in', 125000, now() - interval '1 hour', 'TXN001', uo) returning id into e1;
  insert into public.payment_events(tenant_id, client_ref, channel, direction, amount_santim, occurred_at, provider_txn_id, received_by) values (ta, 'event-0002', 'bank', 'in', 50000, now() - interval '1 hour', null, uo) returning id into e2;
  insert into public.payment_events(tenant_id, client_ref, channel, direction, amount_santim, occurred_at, provider_txn_id, received_by) values (ta, 'event-0003', 'telebirr', 'in', 70000, now() - interval '1 hour', 'TXN003', uo) returning id into e3;
  insert into public.payment_events(tenant_id, client_ref, channel, direction, amount_santim, occurred_at, provider_txn_id, received_by) values (ta, 'event-0004', 'telebirr', 'in', 99900, now() - interval '1 hour', 'TXN004', uo) returning id into e4;

  -- who may
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.wh_confirm_incoming(e1); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'staff=' || m || ' (expect not_allowed); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  begin perform public.wh_confirm_incoming(e1); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'other business=' || m || ' (expect event_not_found); ';

  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  p1 := public.wh_confirm_incoming(e1);
  p2 := public.wh_confirm_incoming(e1);
  r := r || 'second tap is the same=' || (p1 = p2) || ' (expect true); ';
  reset role;
  r := r || 'repayment=' || (select trim_scale(amount) || '/' || method || '/' || reference from public.payments where id = p1) || ' (expect 1250/telebirr/TXN001); ';
  r := r || 'repayments=' || (select count(*) from public.payments where customer_id = ca) || ' (expect 1); balance=' || (select trim_scale(balance) from public.customer_balances where customer_id = ca) || ' (expect 0); ';
  r := r || 'event=' || (select status from public.payment_events where id = e1) || ' (expect matched); off the list=' || (select count(*) from public.payment_match_queue where event_id = e1) || ' (expect 0); ';

  -- another payment of the same amount fits the same sale in the queue; it is not taken for it
  insert into public.payment_events(tenant_id, client_ref, channel, direction, amount_santim, occurred_at, provider_txn_id, received_by) values (ta, 'event-0005', 'telebirr', 'in', 125000, now() - interval '30 minutes', 'TXN005', uo) returning id into e5;
  set local role authenticated;
  begin perform public.wh_confirm_incoming(e5); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'sale confirmed before=' || m || ' (expect sale_taken); ';
  begin perform public.wh_confirm_incoming(e4); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'no sale=' || m || ' (expect not_exact); ';
  begin perform public.wh_confirm_incoming(e3); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'owes less now=' || m || ' (expect owes_less); ';

  -- typed in by hand first
  p2 := public.record_repayment(cb, 500, 'bank', null, 'by-hand-1');
  begin perform public.wh_confirm_incoming(e2); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'typed in before=' || m || ' (expect already_recorded); ';
  perform public.repayment_void(p2, 'typed twice');
  p2 := public.wh_confirm_incoming(e2);
  reset role;
  r := r || 'after that was struck out=' || (select trim_scale(amount) || '/' || method from public.payments where id = p2) || ' (expect 500/bank); ';

  -- taking it back
  set local role authenticated;
  perform public.wh_undo_incoming(e1, 'Not this customer');
  perform public.wh_undo_incoming(e1, 'Not this customer');
  reset role;
  r := r || 'balance after undo=' || (select trim_scale(balance) from public.customer_balances where customer_id = ca) || ' (expect 1250); struck out once=' || (select count(*) from public.repayment_voids where payment_id = p1) || ' (expect 1); event after undo=' || (select status from public.payment_events where id = e1) || ' (expect review); ';
  update public.payment_events set status = 'ignored' where id = e5;
  set local role authenticated;
  p2 := public.wh_confirm_incoming(e1);
  r := r || 'confirmed again is a new one=' || (p2 <> p1) || ' (expect true); ';
  -- struck out on the customer's page: undo only puts the payment back
  perform public.repayment_void(p2, 'on the page');
  perform public.wh_undo_incoming(e1, 'Not this customer');
  reset role;
  r := r || 'struck out elsewhere=' || (select count(*) from public.repayment_voids where payment_id = p2) || '/' || (select trim_scale(balance) from public.customer_balances where customer_id = ca) || ' (expect 1/1250); ';
  set local role authenticated;
  begin perform public.wh_undo_incoming(e4, 'Not this customer'); m := 'allowed'; exception when others then m := sqlerrm; end; r := r || 'never confirmed=' || m || ' (expect event_not_found); ';

  -- reading and writing the table
  select count(*) into n from public.wh_incoming_confirms; r := r || 'owner sees=' || n || ' (expect 3); ';
  begin insert into public.wh_incoming_confirms(tenant_id, event_id, sale_id, payment_id) values (ta, e4, s1, p1); m := 'allowed'; exception when others then m := 'denied'; end; r := r || 'direct write=' || m || ' (expect denied); ';
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  select count(*) into n from public.wh_incoming_confirms; r := r || 'staff sees=' || n || ' (expect 0); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.wh_incoming_confirms; r := r || 'other sees=' || n || ' (expect 0); ';
  reset role;
  r := r || 'anon=' || has_function_privilege('anon', 'public.wh_confirm_incoming(uuid)', 'execute') || ' (expect false); ';
  r := r || 'write lock=' || (select count(*) from pg_trigger where tgrelid = 'public.wh_incoming_confirms'::regclass and tgname = 'galmee_write_lock') || ' (expect 1)';
  raise exception 'RESULTS: %', r;
end $$;
