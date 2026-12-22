-- wh_queue_receipt: "Send to Telegram" for a wholesale receipt (credit sale WS- or repayment WR-), M-next
-- "Telegram receipt via notifications queue". Same contract as pharmacy's ph_queue_sale_receipt:
-- the app renders the receipt text with the receipt kit (renderTelegramText, the same data as the paper, in the
-- shop's language) and passes it here. This function only queues it, and only when:
--   * the record belongs to the caller's business and already has its receipt number (wh_receipts),
--   * the shop has at least one active Telegram connection (bot_links kind customer),
--   * the text names that receipt number (so it cannot be swapped for another message),
--   * the receipt has been sent fewer than 3 times (no spamming a shop).
-- One notification per connected chat (a shop may have the owner's and the shopkeeper's phone connected);
-- each counts as one send in wh_receipt_sends. Receipts are transactional: never budgeted, never held.

create table if not exists public.wh_receipt_sends (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  ref_table text not null check (ref_table in ('sales','payments')),
  ref_id uuid not null,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  sent_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists wh_receipt_sends_ref_idx on public.wh_receipt_sends (tenant_id, ref_table, ref_id);
create index if not exists wh_receipt_sends_notification_idx on public.wh_receipt_sends (notification_id);
alter table public.wh_receipt_sends enable row level security;
drop policy if exists wh_receipt_sends_select on public.wh_receipt_sends;
create policy wh_receipt_sends_select on public.wh_receipt_sends
  for select to authenticated using (tenant_id = (select private.current_tenant()));
revoke all on public.wh_receipt_sends from anon;
revoke insert, update, delete, truncate on public.wh_receipt_sends from authenticated;
grant select on public.wh_receipt_sends to authenticated;

create or replace function private.wh_queue_receipt(p_kind text, p_id uuid, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.core_require_tenant();
  v_table text;
  v_customer uuid;
  v_no text;
  v_sent int;
  v_n int := 0;
  l record;
  v_note uuid;
begin
  if p_kind = 'sale' then
    v_table := 'sales';
    select s.customer_id into v_customer from public.sales s where s.id = p_id and s.tenant_id = v_tenant;
  elsif p_kind = 'repayment' then
    v_table := 'payments';
    select p.customer_id into v_customer from public.payments p where p.id = p_id and p.tenant_id = v_tenant;
  else
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if v_customer is null then raise exception 'not_found' using errcode = 'P0002'; end if;

  select r.receipt_no into v_no from public.wh_receipts r
   where r.ref_table = v_table and r.ref_id = p_id and r.tenant_id = v_tenant;
  if v_no is null then raise exception 'no_receipt_no' using errcode = '22023'; end if;
  if p_body is null or length(p_body) > 3500 or strpos(p_body, v_no) = 0 then
    raise exception 'bad_body' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('wh_receipt_send:' || p_id::text, 0));
  select count(*) into v_sent from public.wh_receipt_sends x
   where x.tenant_id = v_tenant and x.ref_table = v_table and x.ref_id = p_id;
  if v_sent >= 3 then raise exception 'send_limit' using errcode = '22023'; end if;

  for l in
    select b.chat_id from public.bot_links b
     where b.tenant_id = v_tenant and b.customer_id = v_customer and b.kind = 'customer' and b.active
     order by b.created_at
  loop
    exit when v_sent + v_n >= 3;
    v_note := private.bot_queue_notification(v_tenant, 'telegram', l.chat_id, p_body);
    insert into public.wh_receipt_sends (tenant_id, ref_table, ref_id, notification_id, sent_by)
      values (v_tenant, v_table, p_id, v_note, auth.uid());
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'not_connected' using errcode = 'P0002'; end if;
  return v_n;
end $$;
revoke all on function private.wh_queue_receipt(text, uuid, text) from public, anon;
grant execute on function private.wh_queue_receipt(text, uuid, text) to authenticated;

create or replace function public.wh_queue_receipt(p_kind text, p_id uuid, p_body text)
returns integer
language sql
security invoker
set search_path = ''
as $$ select private.wh_queue_receipt(p_kind, p_id, p_body) $$;
revoke all on function public.wh_queue_receipt(text, uuid, text) from public, anon;
grant execute on function public.wh_queue_receipt(text, uuid, text) to authenticated;
