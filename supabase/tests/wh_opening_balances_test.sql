-- wh_opening_balances test. Run after the migration; it RAISES so everything rolls back.
do $t$
declare uo uuid := gen_random_uuid(); um uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ux uuid := gen_random_uuid();
  ta uuid; tb uuid; c1 uuid; c2 uuid; j jsonb; j2 jsonb; r text := ''; msg text; n int; v numeric; i int; g record;
begin
  insert into auth.users(id, aud, role, email) values (uo,'authenticated','authenticated','whob-o@test.invalid'),
    (um,'authenticated','authenticated','whob-m@test.invalid'), (us,'authenticated','authenticated','whob-s@test.invalid'),
    (ux,'authenticated','authenticated','whob-x@test.invalid');
  insert into public.tenants(name, vertical) values ('WHOB A','wholesale') returning id into ta;
  insert into public.tenants(name, vertical) values ('WHOB B','wholesale') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner','owner'), (um, ta, 'Manager','manager'),
    (us, ta, 'Staff','staff'), (ux, tb, 'Other','owner');
  insert into public.customers(tenant_id, name, phone) values (ta, 'Kedir Suq', '0911 22 33 44') returning id into c1;
  insert into public.customers(tenant_id, name) values (ta, 'Almaz Shop') returning id into c2;
  insert into public.customers(tenant_id, name) values (ta, 'Twin Shop'), (ta, 'twin shop');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  j := public.wh_add_opening_balance('  New   Shop ', '251922000111', 125050, 'ref-new-0001');
  select l.amount into v from public.credit_ledger l where l.customer_id = (j->>'customer_id')::uuid;
  r := r || 'new shop created=' || (j->>'created') || ' amount=' || v || ' (expect true 1250.50); ';
  select c.name || '/' || c.phone into msg from public.customers c where c.id = (j->>'customer_id')::uuid;
  r := r || 'stored=' || msg || ' (expect New Shop/0922000111); ';
  j2 := public.wh_add_opening_balance('New Shop', '251922000111', 125050, 'ref-new-0001');
  select count(*) into n from public.credit_ledger l where l.customer_id = (j->>'customer_id')::uuid;
  r := r || 'replay=' || (j2->>'replay') || ' rows=' || n || ' (expect true 1); ';
  j := public.wh_add_opening_balance('Kedir', '251911223344', 50000, 'ref-phone-001');
  r := r || 'match by phone=' || ((j->>'customer_id')::uuid = c1) || ' created=' || (j->>'created') || ' (expect true false); ';
  perform set_config('request.jwt.claims', json_build_object('sub', um, 'role', 'authenticated')::text, true);
  j := public.wh_add_opening_balance('almaz shop', '251700123456', 30000, 'ref-name-0001');
  select c.phone into msg from public.customers c where c.id = c2;
  r := r || 'manager, match by name=' || ((j->>'customer_id')::uuid = c2) || ' phone filled=' || coalesce(msg, 'null') || ' (expect true 0700123456); ';
  begin perform public.wh_add_opening_balance('Twin Shop', null, 100, 'ref-twin-0001'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'two same names=' || msg || ' (expect duplicate_name); ';
  begin perform public.wh_add_opening_balance('X', '0911', 100, 'ref-bad-00001'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'bad phone=' || msg || '; ';
  begin perform public.wh_add_opening_balance('X', null, 0, 'ref-bad-00002'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'zero=' || msg || '; ';
  begin perform public.wh_add_opening_balance('  ', null, 100, 'ref-bad-00003'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'blank name=' || msg || '; ';
  begin perform public.wh_add_opening_balance('<b>', null, 100, 'ref-bad-00004'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'tag name=' || msg || '; ';
  begin perform public.wh_add_opening_balance('X', null, 100, 'short'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'short ref=' || msg || ' (expect bad_phone, bad_amount, bad_name, bad_name, bad_client_ref); ';
  for i in 1..20 loop
    perform public.wh_add_opening_balance('Loop shop ' || i, null, i * 1000, 'ref-loop-' || lpad(i::text, 4, '0'));
  end loop;
  perform public.wh_add_opening_balance('Loop shop 7', null, 7000, 'ref-loop-0007');
  select count(*), sum(l.amount) into n, v from public.credit_ledger l join public.customers c on c.id = l.customer_id
   where c.name like 'Loop shop %' and l.ref_table = 'wh_opening_balances';
  r := r || '20 entries + 1 replay: rows=' || n || ' sum=' || v || ' (expect 20 2100.00); ';
  select coalesce(sum(b.balance), 0) into v from public.customer_balances b where b.customer_id = c1;
  r := r || 'Kedir balance=' || v || ' (expect 500.00); ';
  select count(*) into n from public.wh_opening_balances;
  r := r || 'rows seen by business=' || n || ' (expect 23); ';
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  begin perform public.wh_add_opening_balance('Staff shop', null, 100, 'ref-staff-001'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'staff=' || msg || ' (expect not_allowed); ';
  begin insert into public.wh_opening_balances(customer_id, amount, client_ref) values (c1, 1, 'ref-direct-01'); msg := 'ran';
  exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'direct insert=' || msg || ' (expect denied); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  select count(*) into n from public.wh_opening_balances;
  r := r || 'other business sees=' || n || ' (expect 0); ';
  j := public.wh_add_opening_balance('Kedir Suq', '251911223344', 100, 'ref-new-0001');
  r := r || 'other business same ref+phone: created=' || (j->>'created') || ' replay=' || (j->>'replay') || ' (expect true false); ';
  perform set_config('role', 'postgres', true);
  -- grade: an opening balance fully repaid is not a lending cycle
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, note) values (ta, c2, 'repayment', 300, 'paid');
  select * into g from private.wh_grade_inputs(c2, (now() at time zone 'Africa/Addis_Ababa')::date);
  r := r || 'grade after repaying opening only: cycles=' || g.cycles || ' ratio=' || coalesce(g.on_time_ratio::text, 'null') || ' (expect 0 null); ';
  perform set_config('role', 'anon', true);
  begin perform public.wh_add_opening_balance('A', null, 100, 'ref-anon-0001'); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'anon=' || msg || ' (expect denied); ';
  perform set_config('role', 'postgres', true);
  raise exception 'RESULTS: %', r;
end $t$;
