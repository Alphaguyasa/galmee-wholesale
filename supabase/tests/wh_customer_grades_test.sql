-- wh_customer_grades test. Run after the migration in the same block (or wrapped with it); it RAISES so everything
-- rolls back. Uses the existing demo owners (no auth.users writes). Ledger rows are dated in the future so they fall
-- after the demo business went live; the grade is worked out for a "today" after the last row.
do $$
declare
  tw uuid := '5cbc61a2-64f1-40d6-988b-80dd1308f2f1';  -- Galmee Wholesale Demo
  us uuid := 'b7d70eee-5347-41e8-a5af-9ee93760f83f';  -- its owner
  up uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- Galmee Pharmacy Demo owner
  b timestamptz := date_trunc('day', now()) + interval '1 day' + interval '9 hours';
  bd date := ((date_trunc('day', now()) + interval '1 day' + interval '9 hours') at time zone 'Africa/Addis_Ababa')::date;
  ca uuid; cb uuid; cc uuid; cn uuid; co uuid; g record; r text := '';
begin
  insert into public.customers(tenant_id, name) values (tw, 'Grade Test A') returning id into ca;
  insert into public.customers(tenant_id, name) values (tw, 'Grade Test B') returning id into cb;
  insert into public.customers(tenant_id, name) values (tw, 'Grade Test C') returning id into cc;
  insert into public.customers(tenant_id, name) values (tw, 'Grade Test N') returning id into cn;
  insert into public.customers(tenant_id, name) values (tw, 'Grade Test Open') returning id into co;

  insert into public.credit_ledger(tenant_id, customer_id, type, amount, created_at) values
    -- A: three cycles, always paid within 30 days
    (tw, ca, 'debt', 1000, b), (tw, ca, 'repayment', 1000, b + interval '10 days'),
    (tw, ca, 'debt', 500, b + interval '20 days'), (tw, ca, 'repayment', 500, b + interval '30 days'),
    (tw, ca, 'debt', 800, b + interval '40 days'), (tw, ca, 'repayment', 300, b + interval '45 days'), (tw, ca, 'repayment', 500, b + interval '50 days'),
    -- B: first cycle 10 days late, then on time
    (tw, cb, 'debt', 1000, b), (tw, cb, 'repayment', 1000, b + interval '40 days'),
    (tw, cb, 'debt', 1000, b + interval '50 days'), (tw, cb, 'repayment', 1000, b + interval '60 days'),
    (tw, cb, 'debt', 1000, b + interval '70 days'), (tw, cb, 'repayment', 1000, b + interval '80 days'),
    -- C: every cycle 40 days late
    (tw, cc, 'debt', 1000, b), (tw, cc, 'repayment', 1000, b + interval '70 days'),
    (tw, cc, 'debt', 1000, b + interval '75 days'), (tw, cc, 'repayment', 1000, b + interval '145 days'),
    (tw, cc, 'debt', 1000, b + interval '150 days'), (tw, cc, 'repayment', 1000, b + interval '220 days'),
    -- N: one real cycle; the imported opening balance and its repayment never count
    (tw, cn, 'debt', 5000, b), (tw, cn, 'repayment', 5000, b + interval '5 days'),
    (tw, cn, 'debt', 200, b + interval '10 days'), (tw, cn, 'repayment', 200, b + interval '15 days');
  update public.credit_ledger set ref_table = 'import_drafts' where customer_id = cn and amount = 5000;
  insert into public.credit_ledger(tenant_id, customer_id, type, amount, created_at, due_date) values
    -- Open: three good cycles, then a debt due 20 days before "today" -> overdue 20 -> B
    (tw, co, 'debt', 100, b, null), (tw, co, 'repayment', 100, b + interval '5 days', null),
    (tw, co, 'debt', 100, b + interval '10 days', null), (tw, co, 'repayment', 100, b + interval '15 days', null),
    (tw, co, 'debt', 100, b + interval '20 days', null), (tw, co, 'repayment', 100, b + interval '25 days', null),
    (tw, co, 'debt', 400, b + interval '200 days', bd + 210);

  perform private.wh_store_grade(x, bd + 230) from unnest(array[ca, cb, cc, cn, co]) x;
  for g in
    select c.name, k.grade, k.cycles, k.on_time_ratio, k.max_days_late, k.overdue_days
      from public.wh_customer_grade_cache k join public.customers c on c.id = k.customer_id
     where k.customer_id in (ca, cb, cc, cn, co) order by c.name
  loop
    r := r || g.name || '=' || g.grade || '/' || g.cycles || '/' || coalesce(g.on_time_ratio::text, '-') || '/' || g.max_days_late || '/' || g.overdue_days || '; ';
  end loop;
  r := r || '(expect A=A/3/1.000/0/0; B=B/3/0.667/10/0; C=C/3/0.000/40/0; N=N/1/1.000/0/0; Open=B/3/1.000/0/20); ';

  -- Members read their own cache; nobody writes it directly; one-shop refresh only for their own shops.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  r := r || 'owner sees=' || (select count(*) from public.wh_customer_grade_cache where customer_id in (ca, cb, cc, cn, co)) || ' (expect 5); ';
  begin
    update public.wh_customer_grade_cache set grade = 'A' where customer_id = cc;
    r := r || 'owner update rows=' || (select count(*) from public.wh_customer_grade_cache where customer_id = cc and grade = 'A') || ' (expect refused); ';
  exception when insufficient_privilege then r := r || 'owner update=refused (expect refused); ';
  end;
  begin
    insert into public.wh_customer_grade_cache(customer_id, tenant_id, grade, cycles, max_days_late, overdue_days) values (ca, tw, 'A', 9, 0, 0);
    r := r || 'owner insert (expect refused); ';
  exception when insufficient_privilege then r := r || 'owner insert=refused (expect refused); ';
  end;
  r := r || 'refresh own=' || coalesce(public.wh_refresh_grade(ca), 'null') || ' (expect N: the rows are in the future for real today); ';
  r := r || 'may run nightly=' || has_function_privilege('authenticated', 'private.wh_refresh_all_grades(date)', 'execute')
       || ' inputs=' || has_function_privilege('authenticated', 'private.wh_grade_inputs(uuid, date)', 'execute') || ' (expect false false); ';

  perform set_config('request.jwt.claims', json_build_object('sub', up, 'role', 'authenticated')::text, true);
  r := r || 'other business sees=' || (select count(*) from public.wh_customer_grade_cache where customer_id in (ca, cb, cc, cn, co)) || ' (expect 0); ';
  begin
    perform public.wh_refresh_grade(ca);
    r := r || 'other business refreshed (expect customer_not_found); ';
  exception when others then r := r || 'other business refresh=' || sqlerrm || ' (expect customer_not_found); ';
  end;

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    perform 1 from public.wh_customer_grade_cache limit 1;
    r := r || 'anon read (expect refused); ';
  exception when insufficient_privilege then r := r || 'anon read=refused (expect refused); ';
  end;
  r := r || 'anon may refresh=' || has_function_privilege('anon', 'public.wh_refresh_grade(uuid)', 'execute') || ' (expect false); ';

  perform set_config('role', 'postgres', true);
  r := r || 'nightly ran=' || (private.wh_refresh_all_grades(bd + 230) > 0) || ' (expect true); ';
  r := r || 'cron=' || (select schedule from cron.job where jobname = 'galmee-wh-grades') || ' (expect 30 21 * * *); ';
  raise exception 'WH_GRADES_TEST_RESULTS: %', r;
end $$;
