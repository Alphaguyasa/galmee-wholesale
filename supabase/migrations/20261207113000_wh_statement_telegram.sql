-- Shop statement on Telegram (WH1 steps 1 and 6).
-- * private.wh_statement_rows: a shop's last 10 credit-book entries with the running balance (bot / service only).
-- * private.wh_statement_text: those rows as a short Telegram message in am/om/en with Ethiopian dates.
-- * public.wh_send_statement(customer): owner or manager sends that message to the shop's connected Telegram.
--   At most 3 per shop per day; a shop without Telegram gets 'not_connected'. No grade or anything else is included.

create or replace function private.wh_statement_rows(p_tenant uuid, p_customer uuid)
returns table (entry_at timestamptz, kind text, amount numeric, balance_after numeric)
language sql stable security definer set search_path = '' as $$
  select x.created_at, x.type, x.amount, x.balance_after
    from (
      select l.created_at, l.id, l.type, l.amount,
             sum(case when l.type = 'debt' then l.amount else -l.amount end)
               over (order by l.created_at, l.id rows between unbounded preceding and current row) as balance_after
        from public.credit_ledger l
       where l.tenant_id = p_tenant and l.customer_id = p_customer
    ) x
   order by x.created_at desc, x.id desc
   limit 10
$$;

create or replace function private.wh_statement_text(p_tenant uuid, p_customer uuid, p_lang text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_lang text := case when p_lang in ('am', 'om', 'en') then p_lang else 'am' end;
  v_business text;
  v_shop text;
  v_balance numeric;
  v_lines text := '';
  r record;
begin
  select t.name into v_business from public.tenants t where t.id = p_tenant;
  select c.name into v_shop from public.customers c where c.id = p_customer and c.tenant_id = p_tenant;
  if v_business is null or v_shop is null then return null; end if;
  select coalesce(sum(case when l.type = 'debt' then l.amount else -l.amount end), 0) into v_balance
    from public.credit_ledger l where l.tenant_id = p_tenant and l.customer_id = p_customer;

  for r in select * from private.wh_statement_rows(p_tenant, p_customer) order by entry_at, kind loop
    v_lines := v_lines || E'\n' || private.bot_eth_day((r.entry_at at time zone 'Africa/Addis_Ababa')::date, v_lang) || ' — '
      || case
           when r.kind = 'debt' then case v_lang when 'om' then 'Liqii' when 'en' then 'Credit' else 'ዱቤ' end
           else case v_lang when 'om' then 'Kaffaltii' when 'en' then 'Paid' else 'ክፍያ' end
         end
      || ' ' || private.bot_num(r.amount) || ' | '
      || case v_lang when 'om' then 'Hafe' when 'en' then 'Left' else 'ቀሪ' end || ' ' || private.bot_num(r.balance_after);
  end loop;

  return left(
    v_business || ' — ' || v_shop || E'\n'
    || case v_lang
         when 'om' then 'Haftee: birrii ' || private.bot_num(v_balance)
         when 'en' then 'Balance: ' || private.bot_num(v_balance) || ' birr'
         else 'ቀሪ ሂሳብ: ' || private.bot_num(v_balance) || ' ብር'
       end
    || case when v_lines = '' then '' else E'\n' || v_lines end
    || E'\n\n'
    || case v_lang
         when 'om' then 'Ibsa guutuu ' || v_business || ' irraa gaafadhaa — Galmee'
         when 'en' then 'Ask ' || v_business || ' for the full statement — Galmee'
         else 'ሙሉ መግለጫ ከ' || v_business || ' ይጠይቁ — ገልሜ'
       end,
    4000);
end $$;

create or replace function public.wh_send_statement(p_customer uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := private.current_tenant();
  v_role text := private.current_app_role()::text;
  v_sent integer := 0;
  v_text text;
  l record;
begin
  if v_tenant is null or v_role not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.customers c where c.id = p_customer and c.tenant_id = v_tenant) then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;
  for l in
    select b.chat_id, b.lang from public.bot_links b
     where b.tenant_id = v_tenant and b.customer_id = p_customer and b.kind = 'customer' and b.active
  loop
    if (select count(*) from public.notifications n
         where n.tenant_id = v_tenant and n.channel = 'telegram' and n.to_addr = l.chat_id
           and n.created_at > now() - interval '1 day'
           and (n.body like '%— Galmee' or n.body like '%— ገልሜ')) >= 3 then
      raise exception 'too_many' using errcode = '54000';
    end if;
    v_text := private.wh_statement_text(v_tenant, p_customer, l.lang);
    perform private.bot_queue_notification(v_tenant, 'telegram', l.chat_id, v_text);
    v_sent := v_sent + 1;
  end loop;
  if v_sent = 0 then raise exception 'not_connected' using errcode = 'P0002'; end if;
  return v_sent;
end $$;

revoke all on function private.wh_statement_rows(uuid, uuid) from public, anon, authenticated;
revoke all on function private.wh_statement_text(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.wh_send_statement(uuid) from public, anon;
grant execute on function public.wh_send_statement(uuid) to authenticated;
