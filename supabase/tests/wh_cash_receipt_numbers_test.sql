-- Run after wh_cash_receipt_numbers; it RAISES so everything rolls back.
do $$
declare uo uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ux uuid := gen_random_uuid(); ta uuid; tb uuid; c uuid; i uuid; walk uuid; walk2 uuid; cred uuid; pay uuid; r text := ''; msg text;
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@example.invalid' from unnest(array[uo, us, ux]) u;
  insert into public.tenants(name, vertical) values ('Rec W', 'wholesale') returning id into ta;
  insert into public.tenants(name, vertical) values ('Rec W2', 'wholesale') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (uo, ta, 'Owner', 'owner'), (us, ta, 'Clerk', 'staff'), (ux, tb, 'Other', 'owner');
  insert into public.customers(tenant_id, name) values (ta, 'Shop') returning id into c;
  insert into public.items(tenant_id, name_en, price) values (ta, 'Sugar', 100) returning id into i;
  insert into public.stock_batches(tenant_id, item_id, qty) values (ta, i, 50);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  set local role authenticated;
  cred := public.record_sale(jsonb_build_array(jsonb_build_object('item_id', i, 'qty', 1, 'price', 100)), c, 0, 'cash', 'rec-1');
  walk := public.record_sale(jsonb_build_array(jsonb_build_object('item_id', i, 'qty', 2, 'price', 100)), null, 200, 'cash', 'rec-2');
  walk2 := public.record_sale(jsonb_build_array(jsonb_build_object('item_id', i, 'qty', 1, 'price', 100)), null, 100, 'cash', 'rec-3');
  r := r || 'credit sale=' || public.wh_receipt_no('sale', cred) || ' (expect WS-000001); ';
  r := r || 'cash sale=' || public.wh_receipt_no('sale', walk) || ' (expect WS-000002); ';
  r := r || 'cash sale again=' || public.wh_receipt_no('sale', walk) || ' (expect WS-000002); ';
  r := r || 'next cash sale=' || public.wh_receipt_no('sale', walk2) || ' (expect WS-000003); ';
  select id into pay from public.payments where ref_table = 'sales' and ref_id = walk;
  begin perform public.wh_receipt_no('repayment', coalesce(pay, gen_random_uuid())); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'the money of a cash sale is no repayment=' || msg || ' (expect not_found); ';
  begin perform public.wh_receipt_no('other', walk); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'bad kind=' || msg || ' (expect bad_kind); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ux, 'role', 'authenticated')::text, true);
  begin perform public.wh_receipt_no('sale', walk); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'another business=' || msg || ' (expect not_found); ';
  reset role; set local role anon;
  begin perform public.wh_receipt_no('sale', walk); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'logged out=' || msg || ' (expect denied)';
  reset role;
  raise exception 'RESULTS: %', r;
end $$;
