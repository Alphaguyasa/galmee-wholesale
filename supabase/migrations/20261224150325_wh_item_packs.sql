-- Goods bought by the carton and also sold by the piece. The carton and the piece stay two items, each with its own price;
-- the owner says once "1 carton of this is 24 of that", and anybody at the counter opens a carton when the pieces run out.
--
-- * Opening takes whole cartons off the oldest deliveries and puts the pieces on the shelf with the same expiry day. What the
--   carton cost is shared out over its pieces to the cent, so the goods in the store are worth the same before and after.
-- * It is written in the stock history as `adjust` with the reason `opened`: neither a sale nor a loss.
-- * Safe to repeat with the same client_ref. A wrong opening is taken back whole while none of its pieces has been sold.

create table public.wh_item_packs (
  pack_item_id uuid primary key references public.items(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  unit_item_id uuid not null references public.items(id) on delete cascade,
  units integer not null check (units between 2 and 10000),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check (pack_item_id <> unit_item_id)
);
create index wh_item_packs_tenant_idx on public.wh_item_packs (tenant_id);
create index wh_item_packs_unit_idx on public.wh_item_packs (unit_item_id);

create table public.wh_pack_openings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  pack_item_id uuid not null references public.items(id) on delete cascade,
  unit_item_id uuid not null references public.items(id) on delete cascade,
  packs integer not null check (packs > 0),
  units integer not null check (units >= 2),
  client_ref uuid not null,
  opened_by uuid,
  opened_at timestamptz not null default now(),
  undone_by uuid,
  undone_at timestamptz,
  unique (tenant_id, client_ref)
);
create index wh_pack_openings_pack_idx on public.wh_pack_openings (pack_item_id, opened_at desc);
create index wh_pack_openings_unit_idx on public.wh_pack_openings (unit_item_id);

alter table public.wh_item_packs enable row level security;
alter table public.wh_pack_openings enable row level security;
revoke all on public.wh_item_packs, public.wh_pack_openings from anon, authenticated;
grant select on public.wh_item_packs, public.wh_pack_openings to authenticated;
create policy wh_item_packs_sel on public.wh_item_packs for select to authenticated using (tenant_id = (select private.current_tenant()));
create policy wh_pack_openings_sel on public.wh_pack_openings for select to authenticated using (tenant_id = (select private.current_tenant()));

-- "1 of p_pack is p_units of p_unit"; p_unit null takes the rule away. Owner and managers.
create function private.wh_set_pack(p_pack uuid, p_unit uuid, p_units integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); v_at uuid := p_unit; v_steps int := 0;
begin
  if private.current_app_role() is null or private.current_app_role()::text not in ('owner', 'manager') then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from public.items i where i.id = p_pack and i.tenant_id = v_tenant;
  if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
  if p_unit is null then
    delete from public.wh_item_packs k where k.pack_item_id = p_pack and k.tenant_id = v_tenant;
    return;
  end if;
  if p_units is null or p_units not between 2 and 10000 then raise exception 'bad_units' using errcode = '22023'; end if;
  perform 1 from public.items i where i.id = p_unit and i.tenant_id = v_tenant and i.active;
  if not found then raise exception 'item_not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wh_packs:' || v_tenant::text, 0));
  -- A carton of boxes of pieces is fine; a circle is not.
  while v_at is not null loop
    if v_at = p_pack or v_steps > 10 then raise exception 'pack_circle' using errcode = '22023'; end if;
    v_steps := v_steps + 1;
    select k.unit_item_id into v_at from public.wh_item_packs k where k.pack_item_id = v_at and k.tenant_id = v_tenant;
    if not found then v_at := null; end if;
  end loop;
  insert into public.wh_item_packs(pack_item_id, tenant_id, unit_item_id, units, updated_by) values (p_pack, v_tenant, p_unit, p_units, auth.uid())
    on conflict (pack_item_id) do update set unit_item_id = excluded.unit_item_id, units = excluded.units, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Opens p_packs whole packs; answers how many loose ones are on hand now. Anybody who works in the business.
create function private.wh_open_pack(p_pack uuid, p_packs integer, p_client_ref uuid)
returns numeric language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); k public.wh_item_packs%rowtype; o public.wh_pack_openings%rowtype; v_id uuid; v_left numeric := p_packs; v_take numeric; b record;
        v_cents bigint; v_count bigint; v_low bigint; v_more bigint; v_batch uuid; x record;
begin
  if private.current_app_role() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_client_ref is null then raise exception 'client_ref_required' using errcode = '22023'; end if;
  if p_packs is null or p_packs not between 1 and 1000 then raise exception 'bad_qty' using errcode = '22023'; end if;
  select * into k from public.wh_item_packs where pack_item_id = p_pack and tenant_id = v_tenant;
  if not found then raise exception 'pack_not_found' using errcode = 'P0002'; end if;
  insert into public.wh_pack_openings(tenant_id, pack_item_id, unit_item_id, packs, units, client_ref, opened_by)
    values (v_tenant, p_pack, k.unit_item_id, p_packs, k.units, p_client_ref, auth.uid()) on conflict (tenant_id, client_ref) do nothing returning id into v_id;
  if v_id is null then
    select * into o from public.wh_pack_openings where tenant_id = v_tenant and client_ref = p_client_ref;
    if o.pack_item_id <> p_pack or o.packs <> p_packs then raise exception 'client_ref_reused' using errcode = '22023'; end if;
  else
    for b in select s.* from public.stock_batches s where s.item_id = p_pack and s.tenant_id = v_tenant and s.qty >= 1
              order by s.expiry_date nulls last, s.received_at, s.id for update loop
      exit when v_left <= 0;
      v_take := least(floor(b.qty), v_left);
      update public.stock_batches set qty = qty - v_take where id = b.id;
      insert into public.stock_movements(tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id)
        values (v_tenant, p_pack, b.id, 'adjust', -v_take, 'opened', 'wh_pack_openings', v_id);
      -- The cost of these packs in cents over their pieces: v_more of them carry one cent more.
      v_cents := round(coalesce(b.cost, 0) * 100 * v_take); v_count := v_take * k.units; v_low := v_cents / v_count; v_more := v_cents % v_count;
      for x in select n, c from (values (v_count - v_more, v_low), (v_more, v_low + 1)) v(n, c) where n > 0 loop
        insert into public.stock_batches(tenant_id, item_id, batch_no, qty, cost, expiry_date, received_at)
          values (v_tenant, k.unit_item_id, b.batch_no, x.n, x.c / 100.0, b.expiry_date, b.received_at) returning id into v_batch;
        insert into public.stock_movements(tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id)
          values (v_tenant, k.unit_item_id, v_batch, 'adjust', x.n, 'opened', 'wh_pack_openings', v_id);
      end loop;
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then raise exception 'insufficient_stock' using errcode = 'P0001'; end if;
  end if;
  return (select coalesce(sum(s.qty), 0) from public.stock_batches s where s.item_id = k.unit_item_id and s.tenant_id = v_tenant);
end $$;

-- Takes an opening back, whole, while all its pieces are still on the shelf. Whoever opened it, or owner and managers.
create function private.wh_undo_opening(p_opening uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); o public.wh_pack_openings%rowtype; m record;
begin
  select * into o from public.wh_pack_openings where id = p_opening and tenant_id = v_tenant for update;
  if not found then raise exception 'opening_not_found' using errcode = 'P0002'; end if;
  if private.current_app_role() is null or (private.current_app_role()::text not in ('owner', 'manager') and o.opened_by is distinct from auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if o.undone_at is not null then return; end if;
  for m in select v.batch_id, v.item_id, v.qty, s.qty as now_qty from public.stock_movements v join public.stock_batches s on s.id = v.batch_id
            where v.tenant_id = v_tenant and v.ref_table = 'wh_pack_openings' and v.ref_id = o.id and v.reason = 'opened' order by v.batch_id for update of s loop
    if m.qty > 0 and m.now_qty <> m.qty then raise exception 'already_sold' using errcode = 'P0001'; end if;
    update public.stock_batches set qty = qty - m.qty where id = m.batch_id;
    insert into public.stock_movements(tenant_id, item_id, batch_id, type, qty, reason, ref_table, ref_id)
      values (v_tenant, m.item_id, m.batch_id, 'adjust', -m.qty, 'opened_back', 'wh_pack_openings', o.id);
  end loop;
  update public.wh_pack_openings set undone_at = now(), undone_by = auth.uid() where id = o.id;
end $$;

create function public.wh_set_pack(p_pack uuid, p_unit uuid, p_units integer) returns void language sql security invoker set search_path = '' as $$ select private.wh_set_pack(p_pack, p_unit, p_units) $$;
create function public.wh_open_pack(p_pack uuid, p_packs integer, p_client_ref uuid) returns numeric language sql security invoker set search_path = '' as $$ select private.wh_open_pack(p_pack, p_packs, p_client_ref) $$;
create function public.wh_undo_opening(p_opening uuid) returns void language sql security invoker set search_path = '' as $$ select private.wh_undo_opening(p_opening) $$;
revoke all on function private.wh_set_pack(uuid, uuid, integer), private.wh_open_pack(uuid, integer, uuid), private.wh_undo_opening(uuid),
  public.wh_set_pack(uuid, uuid, integer), public.wh_open_pack(uuid, integer, uuid), public.wh_undo_opening(uuid) from public, anon;
grant execute on function private.wh_set_pack(uuid, uuid, integer), private.wh_open_pack(uuid, integer, uuid), private.wh_undo_opening(uuid),
  public.wh_set_pack(uuid, uuid, integer), public.wh_open_pack(uuid, integer, uuid), public.wh_undo_opening(uuid) to authenticated;
