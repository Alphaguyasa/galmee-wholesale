-- wh_queue_receipt test. Run after wh_receipt_numbers and wh_queue_receipt; it RAISES so everything rolls back.
do $$
declare uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ux uuid := gen_random_uuid();
  ta uuid; tb uuid; c1 uuid; c2 uuid; cx uuid; s1 uuid; s2 uuid; p1 uuid; sx uuid; no1 text; nop text; r text := ''; msg text; n int;
begin
  insert into auth.users(id, aud, role, email) values (uo,'authenticated','authenticated','whqr-o@test.invalid'),
    (us,'authenticated','authenticated','whqr-s@test.invalid'), (ux,'authenticated','authenticated','whqr-x@test.invalid');
  insert into public.tenants(name, vertical) values ('WHQR A','wholesale') returning id into ta;
  insert into public.tenants(name, vertical) values ('WHQR B','wholesale') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner','owner'), (us, ta, 'Staff','staff'), (ux, tb, 'Other','owner');
  insert into public.customers(tenant_id, name) values (ta, 'Shop one') returning id into c1;
  insert into public.customers(tenant_id, name) values (ta, 'Shop two (no Telegram)') returning id into c2;
  insert into public.customers(tenant_id, name) values (tb, 'Other shop') returning id into cx;
  insert into public.sales(tenant_id, customer_id, total, paid, method) values (ta, c1, 1000, 0, 'cash') returning id into s1;
  insert into public.sales(tenant_id, customer_id, total, paid, method) values (ta, c2, 500, 0, 'cash') returning id into s2;
  insert into public.payments(tenant_id, customer_id, amount, method) values (ta, c1, 300, 'cash') returning id into p1;
  insert into public.sales(tenant_id, customer_id, total, paid, method) values (tb, cx, 50, 0, 'cash') returning id into sx;
  insert into public.bot_links(tenant_id, kind, customer_id, chat_id, lang) values (ta, 'customer', c1, '7001', 'am'), (ta, 'customer', c1, '7002', 'om'),
    (tb, 'customer', cx, '7009', 'am');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  begin perform public.wh_queue_receipt('sale', s1, 'Receipt'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'before number=' || msg || ' (expect no_receipt_no); ';
  no1 := public.wh_receipt_no('sale', s1);
  nop := public.wh_receipt_no('repayment', p1);
  n := public.wh_queue_receipt('sale', s1, E'Shop one\nReceipt ' || no1 || E'\n1,000 ETB');
  r := r || 'staff send to 2 phones=' || n || ' (expect 2); ';
  begin perform public.wh_queue_receipt('sale', s1, 'Receipt WS-999999'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'body without its number=' || msg || ' (expect bad_body); ';
  n := public.wh_queue_receipt('sale', s1, 'Again ' || no1);
  r := r || 'second send=' || n || ' (expect 1); ';
  begin perform public.wh_queue_receipt('sale', s1, 'Third ' || no1); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'fourth send=' || msg || ' (expect send_limit); ';
  n := public.wh_queue_receipt('repayment', p1, 'Repayment ' || nop);
  r := r || 'repayment send=' || n || ' (expect 2); ';
  perform public.wh_receipt_no('sale', s2);
  begin perform public.wh_queue_receipt('sale', s2, 'x ' || (select receipt_no from public.wh_receipts where ref_id = s2)); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  r := r || 'shop without Telegram=' || msg || ' (expect not_connected); ';
  begin perform public.wh_queue_receipt('sale', sx, 'x'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'other business sale=' || msg || ' (expect not_found); ';
  begin perform public.wh_queue_receipt('refund', s1, 'x'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'bad kind=' || msg || ' (expect bad_kind); ';
  select count(*) into n from public.wh_receipt_sends;
  r := r || 'sends visible to business=' || n || ' (expect 5); ';
  begin insert into public.wh_receipt_sends(ref_table, ref_id, notification_id) values ('sales', s1, gen_random_uuid()); msg := 'ran';
  exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'direct insert=' || msg || ' (expect denied); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  select count(*) into n from public.wh_receipt_sends;
  r := r || 'other business sees sends=' || n || ' (expect 0); ';
  perform set_config('role', 'postgres', true);
  select string_agg(to_addr || ':' || class, ',' order by to_addr) into msg from (select distinct to_addr, class from public.notifications where tenant_id = ta) x;
  r := r || 'queued rows=' || msg || ' (expect 7001:transactional,7002:transactional); ';
  perform set_config('role', 'anon', true);
  begin perform public.wh_queue_receipt('sale', s1, no1); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'anon=' || msg || ' (expect denied); ';
  perform set_config('role', 'postgres', true);
  raise exception 'RESULTS: %', r;
end $$;
