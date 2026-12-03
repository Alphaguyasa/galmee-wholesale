-- Test for 20261203093000_wh_wholesale_prices.sql. Run as ONE block after the migration
-- (or with the migration pasted at the top); it always ends in an exception, so nothing stays.
-- Uses the "Galmee Wholesale Demo" business and one other business's owner.
do $t$
declare
  v_tenant uuid := (select id from public.tenants where name = 'Galmee Wholesale Demo');
  v_owner uuid := (select user_id from public.profiles where tenant_id = v_tenant and role = 'owner' limit 1);
  v_other_owner uuid := (select user_id from public.profiles where tenant_id <> v_tenant and role = 'owner' limit 1);
  v_staff uuid := gen_random_uuid();
  v_item uuid := (select id from public.items where tenant_id = v_tenant order by name_en limit 1);
  v_retail numeric := (select price from public.items where id = v_item);
  v_shop uuid := (select id from public.customers where tenant_id = v_tenant order by name limit 1);
  v_walkin uuid := (select id from public.customers where tenant_id = v_tenant order by name offset 1 limit 1);
  r text := ''; n int; v numeric;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values (v_staff, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pricetest-' || v_staff || '@example.invalid', '', now(), now(), '', '', '', '');
  insert into public.profiles (user_id, tenant_id, full_name, role) values (v_staff, v_tenant, 'Price Test', 'staff');

  -- owner sets a wholesale price and flags one shop
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.wh_item_prices (item_id, wholesale_price) values (v_item, v_retail - 1);
  insert into public.wh_wholesale_customers (customer_id) values (v_shop);
  r := r || 'flagged=' || (public.wh_price_for(v_shop, v_item) = v_retail - 1) || '; ';
  r := r || 'unflagged=' || (public.wh_price_for(v_walkin, v_item) = v_retail) || '; ';
  update public.wh_item_prices set wholesale_price = v_retail - 2 where item_id = v_item;
  r := r || 'updated=' || (public.wh_price_for(v_shop, v_item) = v_retail - 2) || '; ';
  begin update public.wh_item_prices set tenant_id = gen_random_uuid() where item_id = v_item; r := r || 'tenant change ALLOWED(bad); ';
  exception when insufficient_privilege then r := r || 'tenant change denied; '; end;
  begin update public.wh_item_prices set wholesale_price = -1 where item_id = v_item; r := r || 'negative ALLOWED(bad); ';
  exception when check_violation then r := r || 'negative refused; '; end;
  execute 'reset role';

  -- staff reads but cannot set
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.wh_item_prices; r := r || 'staff sees prices=' || n || '; ';
  r := r || 'staff price_for=' || (public.wh_price_for(v_shop, v_item) = v_retail - 2) || '; ';
  begin insert into public.wh_wholesale_customers (customer_id) values (v_walkin); r := r || 'staff flag ALLOWED(bad); ';
  exception when insufficient_privilege then r := r || 'staff flag denied; '; end;
  update public.wh_item_prices set wholesale_price = 0 where item_id = v_item; get diagnostics n = row_count; r := r || 'staff update rows=' || n || '; ';
  delete from public.wh_wholesale_customers; get diagnostics n = row_count; r := r || 'staff delete rows=' || n || '; ';
  execute 'reset role';

  -- another business sees nothing and cannot price this business's items
  perform set_config('request.jwt.claims', json_build_object('sub', v_other_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.wh_item_prices where item_id = v_item; r := r || 'other sees=' || n || '; ';
  select public.wh_price_for(v_shop, v_item) into v; r := r || 'other price_for=' || coalesce(v::text, 'null') || '; ';
  begin insert into public.wh_item_prices (item_id, wholesale_price) values (v_item, 1); r := r || 'other insert ALLOWED(bad); ';
  exception when insufficient_privilege then r := r || 'other insert denied; '; end;
  execute 'reset role';

  execute 'set local role anon';
  begin select count(*) into n from public.wh_item_prices; r := r || 'anon read ALLOWED(bad)';
  exception when insufficient_privilege then r := r || 'anon denied'; end;
  execute 'reset role';

  raise exception 'RESULTS: %', r;
end $t$;
