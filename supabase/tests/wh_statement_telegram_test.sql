-- wh_statement_telegram test. Run after the migration in one block; it RAISES so everything rolls back.
-- Uses the existing demo owners (no auth.users writes); the Telegram binding is a fixture row.
do $$
declare
  tw uuid := '5cbc61a2-64f1-40d6-988b-80dd1308f2f1';  -- Galmee Wholesale Demo
  us uuid := 'b7d70eee-5347-41e8-a5af-9ee93760f83f';  -- its owner
  up uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- Galmee Pharmacy Demo owner
  c1 uuid; c2 uuid; txt text; n int; r text := '';
begin
  insert into public.customers(tenant_id, name) values (tw, 'Statement Test Shop') returning id into c1;
  insert into public.customers(tenant_id, name) values (tw, 'Statement Test Unbound') returning id into c2;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, created_at)
    select tw, c1, case when g % 3 = 0 then 'repayment' else 'debt' end, 100 * g, now() - (14 - g) * interval '1 day'
      from generate_series(1, 12) g;
  insert into public.bot_links(tenant_id, kind, customer_id, chat_id, lang, active) values (tw, 'customer', c1, '990001234', 'om', true);

  r := r || 'rows=' || (select count(*) from private.wh_statement_rows(tw, c1))
       || ' last balance=' || (select balance_after from private.wh_statement_rows(tw, c1) order by entry_at desc limit 1)
       || ' (expect 10, 1800); ';
  txt := private.wh_statement_text(tw, c1, 'om');
  r := r || 'om lines=' || (select count(*) from regexp_split_to_table(txt, E'\n') x where x like '% | Hafe %')
       || ' head=' || (txt like '%Statement Test Shop%Haftee: birrii 1,800%')
       || ' foot=' || (txt like '%— Galmee') || ' (expect 10 true true); ';
  r := r || 'am foot=' || (private.wh_statement_text(tw, c1, 'am') like '%ቀሪ ሂሳብ: 1,800 ብር%— ገልሜ')
       || ' other shop=' || coalesce(private.wh_statement_text('b2a3e6ed-0def-44d1-89da-37d08f451de2', c1, 'en'), 'null') || ' (expect true null); ';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  r := r || 'app may read rows=' || has_function_privilege('authenticated', 'private.wh_statement_rows(uuid, uuid)', 'execute')
       || ' text=' || has_function_privilege('authenticated', 'private.wh_statement_text(uuid, uuid, text)', 'execute') || ' (expect false false); ';
  n := public.wh_send_statement(c1);
  perform public.wh_send_statement(c1);
  perform public.wh_send_statement(c1);
  begin
    perform public.wh_send_statement(c1);
    r := r || '4th sent (expect too_many); ';
  exception when others then r := r || '4th=' || sqlerrm || ' (expect too_many); ';
  end;
  begin
    perform public.wh_send_statement(c2);
    r := r || 'unbound sent (expect not_connected); ';
  exception when others then r := r || 'unbound=' || sqlerrm || ' (expect not_connected); ';
  end;
  perform set_config('role', 'postgres', true);
  r := r || 'sent=' || n || ' queued=' || (select count(*) from public.notifications where to_addr = '990001234' and channel = 'telegram' and status = 'queued')
       || ' om=' || (select bool_and(body like '%Haftee: birrii 1,800%') from public.notifications where to_addr = '990001234') || ' (expect 1 3 true); ';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', up, 'role', 'authenticated')::text, true);
  begin
    perform public.wh_send_statement(c1);
    r := r || 'other business sent (expect customer_not_found); ';
  exception when others then r := r || 'other business=' || sqlerrm || ' (expect customer_not_found); ';
  end;
  perform set_config('role', 'postgres', true);
  r := r || 'anon may send=' || has_function_privilege('anon', 'public.wh_send_statement(uuid)', 'execute') || ' (expect false); ';
  raise exception 'WH_STATEMENT_TEST_RESULTS: %', r;
end $$;
