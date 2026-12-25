-- A payment the shop's phone saw (payment_events) and that fits one credit sale exactly is written on the customer's account
-- in one tap, and taken back in one tap.
--
-- * Only what payment_match_queue calls 'exact' at that moment: same amount, within 48 hours, one sale, one payment. Anything
--   else stays for a person to decide on the customer's page.
-- * It becomes an ordinary repayment (record_repayment): receipt, statement, daily cash and reports know it already.
-- * Never twice: a second tap gives the same repayment; a sale that was confirmed once does not take another payment; and a
--   repayment of the same amount that somebody typed in since the money came is found, and then nothing is written.
-- * Taking it back strikes the repayment out (repayment_void) and puts the payment back on the list. A repayment that was
--   struck out on the customer's page is only put back on the list.
-- Owner and managers.

create table public.wh_incoming_confirms (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  event_id uuid not null references public.payment_events(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  confirmed_by uuid,
  confirmed_at timestamptz not null default now(),
  undone_by uuid,
  undone_at timestamptz
);
create unique index wh_incoming_confirms_event_open on public.wh_incoming_confirms (event_id) where undone_at is null;
create unique index wh_incoming_confirms_sale_open on public.wh_incoming_confirms (sale_id) where undone_at is null;
create index wh_incoming_confirms_event_idx on public.wh_incoming_confirms (event_id);
create index wh_incoming_confirms_sale_idx on public.wh_incoming_confirms (sale_id);
create index wh_incoming_confirms_payment_idx on public.wh_incoming_confirms (payment_id);
create index wh_incoming_confirms_tenant_idx on public.wh_incoming_confirms (tenant_id, confirmed_at desc);

alter table public.wh_incoming_confirms enable row level security;
revoke all on public.wh_incoming_confirms from anon, authenticated;
grant select on public.wh_incoming_confirms to authenticated;
create policy wh_incoming_confirms_sel on public.wh_incoming_confirms for select to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));

create function private.wh_confirm_incoming(p_event uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); e public.payment_events%rowtype; q record; s public.sales%rowtype; v_pay uuid; v_amount numeric; v_n int;
begin
  if private.current_app_role() is null or private.current_app_role()::text not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- One at a time for the whole business: two payments that fit the same customer must see each other.
  perform pg_advisory_xact_lock(hashtextextended('wh_incoming:' || v_tenant::text, 0));
  select * into e from public.payment_events x where x.id = p_event and x.tenant_id = v_tenant for update;
  if not found then raise exception 'event_not_found' using errcode = 'P0002'; end if;
  select c.payment_id into v_pay from public.wh_incoming_confirms c where c.event_id = e.id and c.undone_at is null;
  if found then return v_pay; end if;
  if e.status not in ('new', 'review') then raise exception 'not_open' using errcode = 'P0001'; end if;

  select m.match_state, m.matched_sale_id into q from public.payment_match_queue m where m.event_id = e.id and m.tenant_id = v_tenant;
  if not found or q.match_state <> 'exact' or q.matched_sale_id is null then raise exception 'not_exact' using errcode = 'P0001'; end if;
  select * into s from public.sales x where x.id = q.matched_sale_id and x.tenant_id = v_tenant for update;
  if s.customer_id is null then raise exception 'not_exact' using errcode = 'P0001'; end if;
  if exists (select 1 from public.wh_incoming_confirms c where c.sale_id = s.id and c.undone_at is null) then
    raise exception 'sale_taken' using errcode = 'P0001';
  end if;

  v_amount := e.amount_santim / 100.0;
  -- Typed in by hand already? Then writing it again would count the money twice.
  if exists (
    select 1 from public.payments p
     where p.tenant_id = v_tenant and p.customer_id = s.customer_id and p.ref_table is null
       and exists (select 1 from public.credit_ledger l where l.tenant_id = v_tenant and l.type = 'repayment' and l.ref_table = 'payments' and l.ref_id = p.id)
       and not exists (select 1 from public.wh_incoming_confirms c where c.payment_id = p.id and c.undone_at is null)
       and (p.amount = v_amount and p.created_at >= e.occurred_at - interval '10 minutes' or p.reference = e.provider_txn_id)
  ) then raise exception 'already_recorded' using errcode = 'P0001'; end if;
  if coalesce((select b.balance from public.customer_balances b where b.customer_id = s.customer_id and b.tenant_id = v_tenant), 0) < v_amount then
    raise exception 'owes_less' using errcode = 'P0001';
  end if;

  select count(*) into v_n from public.wh_incoming_confirms c where c.event_id = e.id;
  v_pay := private.core_record_repayment(s.customer_id, v_amount, e.channel, e.provider_txn_id, 'incoming:' || e.id || ':' || v_n);
  insert into public.wh_incoming_confirms (tenant_id, event_id, sale_id, payment_id, confirmed_by) values (v_tenant, e.id, s.id, v_pay, auth.uid());
  update public.payment_events set status = 'matched' where id = e.id;
  return v_pay;
end $$;

create function private.wh_undo_incoming(p_event uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); c public.wh_incoming_confirms%rowtype;
begin
  if private.current_app_role() is null or private.current_app_role()::text not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into c from public.wh_incoming_confirms x where x.event_id = p_event and x.tenant_id = v_tenant and x.undone_at is null for update;
  if not found then
    -- a second tap: it is back on the list already
    if exists (select 1 from public.wh_incoming_confirms x where x.event_id = p_event and x.tenant_id = v_tenant) then return; end if;
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.repayment_voids v where v.payment_id = c.payment_id and v.tenant_id = v_tenant) then
    perform private.core_repayment_void(c.payment_id, p_reason);
  end if;
  update public.wh_incoming_confirms set undone_at = now(), undone_by = auth.uid() where id = c.id;
  update public.payment_events set status = 'review' where id = c.event_id and tenant_id = v_tenant;
end $$;

create function public.wh_confirm_incoming(p_event uuid) returns uuid language sql security invoker set search_path = '' as $$ select private.wh_confirm_incoming(p_event) $$;
create function public.wh_undo_incoming(p_event uuid, p_reason text) returns void language sql security invoker set search_path = '' as $$ select private.wh_undo_incoming(p_event, p_reason) $$;
revoke all on function private.wh_confirm_incoming(uuid), private.wh_undo_incoming(uuid, text), public.wh_confirm_incoming(uuid), public.wh_undo_incoming(uuid, text) from public, anon;
grant execute on function private.wh_confirm_incoming(uuid), private.wh_undo_incoming(uuid, text), public.wh_confirm_incoming(uuid), public.wh_undo_incoming(uuid, text) to authenticated;

-- The new table is read-only too while the business is not paid or on hold.
select private.apply_write_locks();
select private.apply_hold_policies();
