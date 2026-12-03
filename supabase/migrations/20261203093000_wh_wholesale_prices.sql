-- Retail / wholesale dual price (2-price case, no price-list tables yet).
-- wh_item_prices: an item's wholesale price (the core items.price stays the retail price).
-- wh_wholesale_customers: shops that buy at the wholesale price.
-- wh_price_for(customer, item): the price a sale to that customer should use.
-- Everyone in the business reads; owner and manager set prices and flags.

create table public.wh_item_prices (
  item_id uuid primary key references public.items(id) on delete cascade,
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  wholesale_price numeric(14,2) not null check (wholesale_price >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index wh_item_prices_tenant_idx on public.wh_item_prices (tenant_id);

create table public.wh_wholesale_customers (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index wh_wholesale_customers_tenant_idx on public.wh_wholesale_customers (tenant_id);

alter table public.wh_item_prices enable row level security;
alter table public.wh_wholesale_customers enable row level security;

create policy wh_item_prices_sel on public.wh_item_prices for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy wh_item_prices_ins on public.wh_item_prices for insert to authenticated
  with check (
    tenant_id = (select private.current_tenant())
    and (select private.current_app_role()) in ('owner', 'manager')
    and exists (select 1 from public.items i where i.id = item_id and i.tenant_id = (select private.current_tenant()))
  );
create policy wh_item_prices_upd on public.wh_item_prices for update to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'))
  with check (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));
create policy wh_item_prices_del on public.wh_item_prices for delete to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));

create policy wh_wholesale_customers_sel on public.wh_wholesale_customers for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy wh_wholesale_customers_ins on public.wh_wholesale_customers for insert to authenticated
  with check (
    tenant_id = (select private.current_tenant())
    and (select private.current_app_role()) in ('owner', 'manager')
    and exists (select 1 from public.customers c where c.id = customer_id and c.tenant_id = (select private.current_tenant()))
  );
create policy wh_wholesale_customers_del on public.wh_wholesale_customers for delete to authenticated
  using (tenant_id = (select private.current_tenant()) and (select private.current_app_role()) in ('owner', 'manager'));

-- Only the price can change on an existing row; tenant, item and audit columns are set by defaults.
revoke all on public.wh_item_prices, public.wh_wholesale_customers from anon, authenticated;
grant select, delete on public.wh_item_prices, public.wh_wholesale_customers to authenticated;
grant insert (item_id, wholesale_price) on public.wh_item_prices to authenticated;
grant update (wholesale_price) on public.wh_item_prices to authenticated;
grant insert (customer_id) on public.wh_wholesale_customers to authenticated;

create or replace function public.wh_price_for(p_customer uuid, p_item uuid)
returns numeric
language sql
stable
security invoker
set search_path = public, private
as $$
  select coalesce(
    (select wp.wholesale_price
       from public.wh_item_prices wp
       join public.wh_wholesale_customers wc on wc.customer_id = p_customer and wc.tenant_id = wp.tenant_id
      where wp.item_id = p_item),
    (select i.price from public.items i where i.id = p_item)
  );
$$;
revoke all on function public.wh_price_for(uuid, uuid) from public, anon;
grant execute on function public.wh_price_for(uuid, uuid) to authenticated;
