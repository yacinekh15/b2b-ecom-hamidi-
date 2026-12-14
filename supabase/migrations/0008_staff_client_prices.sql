-- 0008: prices of a given client, for staff taking an order by phone.
--
-- my_prices() only returns the caller's own prices. When a worker enters an
-- order for a client ("Commande par téléphone"), the screen should show the
-- prices that client will pay (special price > discount > base). The order
-- itself is still priced by the order_items trigger, never by the app.
-- Only users with orders.manage may call it.

create or replace function public.client_prices_for(p_client uuid)
returns table (packaging_id bigint, price numeric, base_price numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_permission('orders.manage') then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_client and role = 'client') then
    raise exception 'Client introuvable.';
  end if;

  return query
  select pp.packaging_id,
         public.effective_price(p_client, pp.packaging_id),
         pp.wholesale_price
  from public.packaging_prices pp
  join public.product_packagings k on k.id = pp.packaging_id and k.is_active
  join public.products p on p.id = k.product_id and p.is_active;
end;
$$;

revoke all on function public.client_prices_for(uuid) from public, anon;
grant execute on function public.client_prices_for(uuid) to authenticated;
