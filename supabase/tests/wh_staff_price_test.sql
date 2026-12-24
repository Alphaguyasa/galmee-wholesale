-- Run after core_sale_01 and wh_staff_wholesale_price; it RAISES so everything rolls back.
do $$
declare uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); ux uuid := gen_random_uuid(); ta uuid; tb uuid; tg uuid; w uuid; n uuid; wx uuid; i1 uuid; i2 uuid; ig uuid; cg uuid; ix uuid;
  r text := ''; msg text; s uuid; x record; k int;
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@example.invalid' from unnest(array[uo, us, ug, ux]) u;
  insert into public.tenants(name, vertical) values ('Price W', 'wholesale') returning id into ta;
  insert into public.tenants(name, vertical) values ('Price W2', 'wholesale') returning id into tb;
  insert into public.tenants(name, vertical) values ('Price P', 'pharmacy') returning id into tg;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Clerk', 'staff'), (ug, tg, 'Cashier', 'staff'), (ux, tb, 'Clerk 2', 'staff');
  insert into public.customers(tenant_id, name) values (ta, 'Wholesale buyer') returning id into w;
  insert into public.customers(tenant_id, name) values (ta, 'Retail buyer') returning id into n;
  insert into public.customers(tenant_id, name) values (tb, 'Other buyer') returning id into wx;
  insert into public.customers(tenant_id, name) values (tg, 'Patient') returning id into cg;
  insert into public.items(tenant_id, name_en, price) values (ta, 'Sugar', 100) returning id into i1;
  insert into public.items(tenant_id, name_en, price) values (ta, 'Salt', 20) returning id into i2;
  insert into public.items(tenant_id, name_en, price) values (tg, 'Pills', 10) returning id into ig;
  insert into public.items(tenant_id, name_en, price) values (tb, 'Sugar', 100) returning id into ix;
  insert into public.stock_batches(tenant_id, item_id, qty) values (ta, i1, 100), (ta, i2, 100), (tg, ig, 100), (tb, ix, 100);
  insert into public.wh_item_prices(item_id, tenant_id, wholesale_price) values (i1, ta, 90), (ix, tb, 80);
  insert into public.wh_wholesale_customers(customer_id, tenant_id) values (w, ta);

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := r || 'switch=' || public.wh_staff_sells_wholesale() || ' (expect true); ';
  s := public.wh_record_credit_sale(jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 2, 'price', 90), jsonb_build_object('item_id', i2, 'qty', 1, 'price', 20)), w, 0, 'cash', 'ref-1');
  select total into x from public.sales where id = s;
  r := r || 'clerk to wholesale buyer=' || trim_scale(x.total) || ' (expect 200); ';
  for x in select * from (values
    ('clerk at 89', i1, 89, w, 'price_mismatch'), ('clerk at 0', i1, 0, w, 'price_mismatch'), ('clerk above', i1, 95, w, 'price_mismatch'), ('clerk at list price', i1, 100, w, 'ok'),
    ('wholesale price to a retail buyer', i1, 90, n, 'price_mismatch'), ('item without a wholesale price', i2, 18, w, 'price_mismatch')) as v(label, item, price, cust, want) loop
    begin perform public.wh_record_credit_sale(jsonb_build_array(jsonb_build_object('item_id', x.item, 'qty', 1, 'price', x.price)), x.cust, 0, 'cash', 'ref-' || x.label); msg := 'ok'; exception when others then msg := sqlerrm; end;
    r := r || x.label || '=' || msg || ' (expect ' || x.want || '); ';
  end loop;
  begin perform public.record_sale(jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 1, 'price', 90)), null, 90, 'cash', 'ref-walkin'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'no customer=' || msg || ' (expect price_mismatch); ';
  begin perform private.core_allowed_price(ta, i1, w); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'clerk calls the hook=' || msg || ' (expect denied); ';
  begin execute 'select count(*) from private.core_price_hooks' into k; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'clerk reads the hooks=' || msg || ' (expect denied); ';

  perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
  begin perform public.wh_record_credit_sale(jsonb_build_array(jsonb_build_object('item_id', i1, 'qty', 1, 'price', 85)), n, 0, 'cash', 'ref-own'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'owner any price=' || msg || ' (expect ok); ';

  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  begin perform public.wh_record_credit_sale(jsonb_build_array(jsonb_build_object('item_id', ix, 'qty', 1, 'price', 80)), wx, 0, 'cash', 'ref-x'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'other business, buyer not marked=' || msg || ' (expect price_mismatch); ';

  perform set_config('request.jwt.claims', json_build_object('sub', ug, 'role', 'authenticated')::text, true);
  begin perform public.record_sale(jsonb_build_array(jsonb_build_object('item_id', ig, 'qty', 1, 'price', 9)), cg, 9, 'cash', 'ref-p'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'pharmacy cashier other price=' || msg || ' (expect price_mismatch); ';
  begin perform public.record_sale(jsonb_build_array(jsonb_build_object('item_id', ig, 'qty', 1)), cg, 10, 'cash', 'ref-p2'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'pharmacy cashier list price=' || msg || ' (expect ok); ';
  reset role;
  raise exception 'RESULTS: %', r;
end $$;
