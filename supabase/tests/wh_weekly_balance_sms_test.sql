-- wh_weekly_balance_sms test. Run with Supabase `execute_sql` after the migration (or wrapped with it in one block);
-- it RAISES so everything rolls back. Uses the existing demo owners (no auth.users writes).
do $$
declare
  tw uuid := '5cbc61a2-64f1-40d6-988b-80dd1308f2f1';  -- Galmee Wholesale Demo
  us uuid := 'b7d70eee-5347-41e8-a5af-9ee93760f83f';  -- its owner
  up uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- Galmee Pharmacy Demo owner
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; c5 uuid; n integer; n2 integer; n3 integer; r text := '';
  monday date := (now() at time zone 'Africa/Addis_Ababa')::date - (extract(isodow from (now() at time zone 'Africa/Addis_Ababa')::date)::int - 1);
  mine text[] := array['0911000971','0911000972','0911000973','0911000975'];
begin
  insert into public.customers(tenant_id, name, phone) values (tw, 'Sms Test One', '0911000971') returning id into c1;
  insert into public.customers(tenant_id, name, phone) values (tw, 'Sms Test Two', '0911000972') returning id into c2;
  insert into public.customers(tenant_id, name, phone) values (tw, 'Sms Test Three', '0911000973') returning id into c3;
  insert into public.customers(tenant_id, name, phone) values (tw, 'Sms Test Four', null) returning id into c4;
  insert into public.customers(tenant_id, name, phone) values (tw, 'Sms Test Five', '0911000975') returning id into c5;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount) values
    (tw, c1, 'debt', 500), (tw, c2, 'debt', 50), (tw, c3, 'debt', 800), (tw, c4, 'debt', 300), (tw, c5, 'debt', 400);

  -- Off by default: nothing for this business.
  perform private.wh_queue_weekly_balance_sms(monday);
  r := r || 'off=' || (select count(*) from public.notifications where to_addr = any(mine)) || ' (expect 0); ';

  -- Owner turns it on and sets two shops (as the owner, through RLS).
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  insert into public.wh_sms_settings(weekly_balance_on) values (true);
  insert into public.wh_customer_sms(customer_id, opted_out) values (c3, true);
  insert into public.wh_customer_sms(customer_id, lang) values (c5, 'om');
  r := r || 'owner sees setting=' || (select count(*) from public.wh_sms_settings where weekly_balance_on) || ' (expect 1); ';
  r := r || 'owner may run job=' || has_function_privilege('authenticated', 'private.wh_queue_weekly_balance_sms(date, numeric)', 'execute') || ' (expect false); ';
  begin
    perform private.wh_queue_weekly_balance_sms(monday);
    r := r || 'authenticated ran job (expect refused); ';
  exception when insufficient_privilege then r := r || 'authenticated job=refused (expect refused); ';
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', up, 'role', 'authenticated')::text, true);
  r := r || 'other business sees setting=' || (select count(*) from public.wh_sms_settings) || ' prefs=' || (select count(*) from public.wh_customer_sms where customer_id in (c3, c5)) || ' (expect 0 0); ';
  begin
    insert into public.wh_customer_sms(customer_id, opted_out) values (c1, true);
    r := r || 'other business wrote pref (expect refused); ';
  exception when insufficient_privilege or check_violation or foreign_key_violation then r := r || 'other business pref=refused (expect refused); ';
  end;

  perform set_config('role', 'postgres', true);
  n := private.wh_queue_weekly_balance_sms(monday);
  r := r || 'queued mine=' || (select string_agg(to_addr, ',' order by to_addr) from public.notifications where to_addr = any(mine))
       || ' (expect 0911000971,0911000975); ';
  r := r || 'om text=' || (select body like '%Liqiin keessan amma birrii 400.00%' from public.notifications where to_addr = '0911000975')
       || ' am text=' || (select body like '%ያለብዎት ዱቤ 500.00 ብር%' from public.notifications where to_addr = '0911000971')
       || ' channel=' || (select string_agg(distinct channel || '/' || status, ',') from public.notifications where to_addr = any(mine))
       || ' (expect true true sms/queued); ';
  n2 := private.wh_queue_weekly_balance_sms(monday + 3);
  r := r || 'same week again=' || n2 || ' (expect 0); ';
  n3 := private.wh_queue_weekly_balance_sms(monday + 7);
  r := r || 'next week mine=' || (select count(*) from public.notifications where to_addr = any(mine)) || ' (expect 4); ';
  r := r || 'cron=' || (select schedule from cron.job where jobname = 'galmee-wh-weekly-balance') || ' (expect 0 6 * * 1); ';
  raise exception 'WH_SMS_TEST_RESULTS: %', r;
end $$;
