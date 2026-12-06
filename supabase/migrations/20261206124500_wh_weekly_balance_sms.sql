-- Weekly balance SMS (decision log 11, Alpha 2026-12-03: all proposed defaults).
-- * Off by default: the owner turns it on for the business (wh_sms_settings.weekly_balance_on).
-- * Per-shop opt-out and language, set by owner or manager (wh_customer_sms; language default Amharic).
-- * Every Monday 09:00 Addis (06:00 UTC), one SMS per shop owing more than 100 birr, with a phone, not opted out.
-- * At most one per shop per week (private.wh_weekly_sms_sends), so running the job twice sends nothing twice.
-- The rows go into the core notifications queue as channel 'sms'; galmee-notify leaves them queued until an
-- SMS provider token exists, so nothing is sent (or paid for) before that.

create table public.wh_sms_settings (
  tenant_id uuid primary key default private.current_tenant() references public.tenants(id) on delete cascade,
  weekly_balance_on boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table public.wh_customer_sms (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  opted_out boolean not null default false,
  lang text not null default 'am' check (lang in ('am', 'om', 'en')),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index wh_customer_sms_tenant_idx on public.wh_customer_sms (tenant_id);

alter table public.wh_sms_settings enable row level security;
alter table public.wh_customer_sms enable row level security;

create policy wh_sms_settings_sel on public.wh_sms_settings for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy wh_sms_settings_ins on public.wh_sms_settings for insert to authenticated
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) = 'owner');
create policy wh_sms_settings_upd on public.wh_sms_settings for update to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) = 'owner')
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) = 'owner');

create policy wh_customer_sms_sel on public.wh_customer_sms for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy wh_customer_sms_ins on public.wh_customer_sms for insert to authenticated
  with check (
    tenant_id = (select private.current_tenant())
    and (select private.current_app_role()) in ('owner', 'manager')
    and exists (select 1 from public.customers c where c.id = customer_id and c.tenant_id = (select private.current_tenant()))
  );
create policy wh_customer_sms_upd on public.wh_customer_sms for update to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'))
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));

revoke all on public.wh_sms_settings, public.wh_customer_sms from anon, authenticated;
grant select on public.wh_sms_settings, public.wh_customer_sms to authenticated;
grant insert (weekly_balance_on), update (weekly_balance_on) on public.wh_sms_settings to authenticated;
grant insert (customer_id, opted_out, lang), update (opted_out, lang) on public.wh_customer_sms to authenticated;

-- One row per shop and week that got the SMS (no client access).
create table private.wh_weekly_sms_sends (
  customer_id uuid not null references public.customers(id) on delete cascade,
  week_start date not null,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  notification_id uuid,
  created_at timestamptz not null default now(),
  primary key (customer_id, week_start)
);
revoke all on private.wh_weekly_sms_sends from public, anon, authenticated;

create or replace function private.wh_weekly_balance_text(p_lang text, p_business text, p_balance numeric)
returns text language sql immutable set search_path = '' as $$
  select left(case p_lang
    when 'om' then format('%s: Liqiin keessan amma birrii %s. Galatoomaa.', p_business, to_char(p_balance, 'FM999G999G990D00'))
    when 'en' then format('%s: Your balance with us is %s birr. Thank you.', p_business, to_char(p_balance, 'FM999G999G990D00'))
    else format('%s፦ ያለብዎት ዱቤ %s ብር ነው። እናመሰግናለን።', p_business, to_char(p_balance, 'FM999G999G990D00'))
  end, 300)
$$;

create or replace function private.wh_queue_weekly_balance_sms(
  p_today date default (now() at time zone 'Africa/Addis_Ababa')::date,
  p_min_balance numeric default 100
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_week date := p_today - (extract(isodow from p_today)::int - 1);
  v_count integer := 0;
  v_note uuid;
  r record;
begin
  for r in
    select t.id as tenant_id, t.name as business, cb.customer_id, cb.phone, cb.balance, coalesce(cs.lang, 'am') as lang
      from public.tenants t
      join public.wh_sms_settings s on s.tenant_id = t.id and s.weekly_balance_on
      join public.customer_balances cb on cb.tenant_id = t.id
      left join public.wh_customer_sms cs on cs.customer_id = cb.customer_id and cs.tenant_id = t.id
     where t.vertical = 'wholesale'
       and cb.balance > p_min_balance
       and cb.phone is not null and length(btrim(cb.phone)) > 0
       and not coalesce(cs.opted_out, false)
       and not exists (select 1 from private.wh_weekly_sms_sends w where w.customer_id = cb.customer_id and w.week_start = v_week)
     order by t.id, cb.balance desc
  loop
    insert into public.notifications (tenant_id, channel, to_addr, body, status)
      values (r.tenant_id, 'sms', btrim(r.phone), private.wh_weekly_balance_text(r.lang, r.business, r.balance), 'queued')
      returning id into v_note;
    insert into private.wh_weekly_sms_sends (customer_id, week_start, tenant_id, notification_id)
      values (r.customer_id, v_week, r.tenant_id, v_note);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function private.wh_weekly_balance_text(text, text, numeric) from public, anon, authenticated;
revoke all on function private.wh_queue_weekly_balance_sms(date, numeric) from public, anon, authenticated;

-- Monday 09:00 Addis Ababa.
select cron.schedule('galmee-wh-weekly-balance', '0 6 * * 1', 'select private.wh_queue_weekly_balance_sms()');
