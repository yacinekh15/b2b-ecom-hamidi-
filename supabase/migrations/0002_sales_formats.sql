-- =====================================================================
--  Sales formats (packagings)
--  A product can be sold in one or several formats, each with its own
--  price:  "À l'unité" (1 bidon)  ·  "Carton de 4" (4 bidons)  ·  ...
--  A product with a single format can only be bought in that format
--  (e.g. "Pack de 6" only).
-- =====================================================================

-- Name of one single item, used for "= 8 bidons" on screen and receipts
alter table public.products
  add column base_unit_fr text not null default 'unité',
  add column base_unit_ar text not null default 'وحدة';

-- Formats: visible to everyone (no price here)
create table public.product_packagings (
  id              bigint generated always as identity primary key,
  product_id      bigint not null references public.products (id) on delete cascade,
  label_fr        text not null,                 -- "Carton de 12"
  label_ar        text not null,                 -- "كرتونة من 12"
  units_per_pack  int  not null check (units_per_pack > 0),
  position        int  not null default 0,
  is_active       boolean not null default true,
  unique (product_id, label_fr)
);
create index on public.product_packagings (product_id);

-- Price per format: protected like before
create table public.packaging_prices (
  packaging_id     bigint primary key references public.product_packagings (id) on delete cascade,
  wholesale_price  numeric(12, 2) not null check (wholesale_price >= 0),
  updated_at       timestamptz not null default now()
);
create trigger packaging_prices_touch before update on public.packaging_prices
for each row execute function public.touch_updated_at();

-- Move existing prices: each product gets one "À l'unité" format
insert into public.product_packagings (product_id, label_fr, label_ar, units_per_pack)
select product_id, 'À l''unité', 'بالوحدة', 1 from public.product_prices;

insert into public.packaging_prices (packaging_id, wholesale_price)
select pk.id, pp.wholesale_price
from public.product_packagings pk
join public.product_prices pp on pp.product_id = pk.product_id;

-- Order lines now point to a format, and keep a copy of it for receipts
alter table public.order_items
  add column packaging_id   bigint references public.product_packagings (id) on delete restrict,
  add column pack_label     text,
  add column units_per_pack int;

update public.order_items oi
set packaging_id = pk.id, pack_label = pk.label_fr, units_per_pack = pk.units_per_pack
from public.product_packagings pk
where pk.product_id = oi.product_id;

alter table public.order_items
  alter column packaging_id   set not null,
  alter column pack_label     set not null,
  alter column units_per_pack set not null;

-- Same product may appear twice in one order in different formats
-- (e.g. 2 cartons + 3 bottles)
alter table public.order_items drop constraint order_items_order_id_product_id_key;
alter table public.order_items add unique (order_id, packaging_id);

-- Price, product and format details always come from the database
create or replace function public.set_order_item_price()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select pk.product_id, pk.label_fr, pk.units_per_pack, pr.wholesale_price
    into new.product_id, new.pack_label, new.units_per_pack, new.unit_price
  from public.product_packagings pk
  join public.packaging_prices pr on pr.packaging_id = pk.id
  join public.products p on p.id = pk.product_id
  where pk.id = new.packaging_id and pk.is_active and p.is_active;

  if not found then
    raise exception 'Format % is not available', new.packaging_id;
  end if;
  return new;
end;
$$;

drop trigger order_items_set_price on public.order_items;
create trigger order_items_set_price
before insert or update of packaging_id on public.order_items
for each row execute function public.set_order_item_price();

-- Browsers choose a format and a quantity, nothing else
revoke insert, update on public.order_items from anon, authenticated;
grant  insert (order_id, packaging_id, qty) on public.order_items to authenticated;
grant  update (qty)                         on public.order_items to authenticated;

-- RLS
alter table public.product_packagings enable row level security;
alter table public.packaging_prices   enable row level security;

create policy "public reads active formats" on public.product_packagings for select to anon, authenticated
  using (is_active or public.has_permission('products.manage'));
create policy "managers write formats" on public.product_packagings for all to authenticated
  using (public.has_permission('products.manage'))
  with check (public.has_permission('products.manage'));

-- No anon policy → visitors never receive prices
create policy "allowed users read format prices" on public.packaging_prices for select to authenticated
  using (public.has_permission('prices.view') or public.has_permission('products.manage'));
create policy "managers write format prices" on public.packaging_prices for all to authenticated
  using (public.has_permission('products.manage'))
  with check (public.has_permission('products.manage'));

-- The old one-price-per-product table is replaced
drop table public.product_prices;
