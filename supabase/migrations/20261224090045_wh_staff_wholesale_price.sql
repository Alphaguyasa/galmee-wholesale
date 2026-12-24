-- wh_staff_wholesale_price: staff sell to a wholesale buyer at the wholesale price (needs core_sale_01_price_hook first).
-- The price is the one the owner or a manager set (wh_item_prices) and only for a shop they marked (wh_wholesale_customers);
-- staff can set neither. Any other price from staff is refused as before.

create function private.wh_allowed_price(p_tenant uuid, p_item uuid, p_customer uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select p.wholesale_price from public.wh_item_prices p
   where p.tenant_id = p_tenant and p.item_id = p_item
     and exists (select 1 from public.wh_wholesale_customers c where c.tenant_id = p_tenant and c.customer_id = p_customer)
$$;
revoke all on function private.wh_allowed_price(uuid, uuid, uuid) from public, anon, authenticated;

insert into private.core_price_hooks (vertical, hook) values ('wholesale', 'wh_allowed_price');

-- The app asks this before it shows staff the wholesale price: on a database without it the answer is an error, and staff stay at retail.
create function public.wh_staff_sells_wholesale() returns boolean language sql stable security invoker set search_path = '' as $$ select true $$;
revoke all on function public.wh_staff_sells_wholesale() from public, anon;
grant execute on function public.wh_staff_sells_wholesale() to authenticated;
