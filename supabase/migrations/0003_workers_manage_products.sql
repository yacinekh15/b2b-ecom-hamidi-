-- =====================================================================
--  Workers can add / edit products, photos, sales formats and prices.
--  Super admin can still switch this off for all workers
--  (role_permissions) or for one worker (user_permission_overrides).
-- =====================================================================

update public.role_permissions
set allowed = true
where role = 'worker' and permission_key = 'products.manage';

-- Remember who last changed a product (shown in the product editor)
alter table public.products
  add column updated_by uuid references auth.users (id) on delete set null;

create or replace function public.set_updated_by()
returns trigger language plpgsql as $$
begin
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger products_set_updated_by
before insert or update on public.products
for each row execute function public.set_updated_by();

-- Changing a format or its price also marks the product as changed
create or replace function public.touch_product_from_packaging()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_product bigint;
begin
  if tg_table_name = 'packaging_prices' then
    select product_id into v_product from public.product_packagings
    where id = new.packaging_id;                -- insert/update only
  elsif tg_op = 'DELETE' then
    v_product := old.product_id;
  else
    v_product := new.product_id;
  end if;

  update public.products set updated_at = now() where id = v_product;
  return null;
end;
$$;

create trigger packagings_touch_product
after insert or update or delete on public.product_packagings
for each row execute function public.touch_product_from_packaging();

create trigger packaging_prices_touch_product
after insert or update on public.packaging_prices
for each row execute function public.touch_product_from_packaging();
