-- =====================================================================
--  Private B2B catalog — initial schema
--  Roles: super_admin, worker, client
--  Public catalog (no prices) · prices only for users with "prices.view"
--  Permissions are data, editable by the super admin.
-- =====================================================================

-- ---------- Types ----------------------------------------------------
create type public.app_role as enum ('super_admin', 'worker', 'client');
create type public.order_status as enum
  ('pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled');

-- ---------- Users ----------------------------------------------------
-- Accounts are created server-side only (service_role), never by sign-up.
-- Login is by username; internally Supabase Auth uses a hidden email
-- like  <username>@<your-domain>.
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  username        text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  role            public.app_role not null default 'client',
  full_name       text,
  company_name    text,
  phone           text,
  address         text,
  preferred_lang  text not null default 'fr' check (preferred_lang in ('fr', 'ar')),
  is_active       boolean not null default true,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now()
);

-- ---------- Permissions (editable by super admin) ---------------------
create table public.permissions (
  key             text primary key,
  description_fr  text not null,
  description_ar  text not null
);

create table public.role_permissions (
  role            public.app_role not null,
  permission_key  text not null references public.permissions (key) on delete cascade,
  allowed         boolean not null default true,
  primary key (role, permission_key)
);

-- Per-user exceptions, e.g. "this one worker may create client accounts"
create table public.user_permission_overrides (
  user_id         uuid not null references public.profiles (id) on delete cascade,
  permission_key  text not null references public.permissions (key) on delete cascade,
  allowed         boolean not null,
  primary key (user_id, permission_key)
);

-- ---------- Helper functions -----------------------------------------
create or replace function public.has_permission(p_key text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role     public.app_role;
  v_active   boolean;
  v_override boolean;
begin
  if auth.uid() is null then
    return false;
  end if;

  select role, is_active into v_role, v_active
  from public.profiles where id = auth.uid();

  if v_role is null or not v_active then
    return false;
  end if;

  if v_role = 'super_admin' then
    return true;                       -- super admin can do everything
  end if;

  select allowed into v_override
  from public.user_permission_overrides
  where user_id = auth.uid() and permission_key = p_key;
  if found then
    return v_override;                 -- per-user exception wins
  end if;

  return coalesce(
    (select allowed from public.role_permissions
     where role = v_role and permission_key = p_key),
    false);
end;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin' and is_active
  );
$$;

-- What the current user may do (the UI uses this to show/hide things)
create or replace function public.my_permissions()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select p.key from public.permissions p where public.has_permission(p.key);
$$;

-- ---------- Catalog ---------------------------------------------------
create table public.categories (
  id          bigint generated always as identity primary key,
  parent_id   bigint references public.categories (id) on delete set null,
  name_fr     text not null,
  name_ar     text not null,
  position    int not null default 0,
  is_active   boolean not null default true
);

create table public.products (
  id              bigint generated always as identity primary key,
  category_id     bigint references public.categories (id) on delete set null,
  sku             text unique,
  name_fr         text not null,
  name_ar         text not null,
  description_fr  text,
  description_ar  text,
  unit            text,                      -- e.g. "carton de 12"
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.products (category_id);

create table public.product_images (
  id            bigint generated always as identity primary key,
  product_id    bigint not null references public.products (id) on delete cascade,
  storage_path  text not null,               -- path inside the "product-images" bucket
  position      int not null default 0
);
create index on public.product_images (product_id);

-- Prices live in their own table so they can be protected separately:
-- the public sees products, only allowed users ever receive prices.
create table public.product_prices (
  product_id       bigint primary key references public.products (id) on delete cascade,
  wholesale_price  numeric(12, 2) not null check (wholesale_price >= 0),
  updated_at       timestamptz not null default now()
);

-- ---------- Orders ----------------------------------------------------
create table public.orders (
  id          bigint generated always as identity primary key,
  client_id   uuid not null references public.profiles (id) on delete restrict,
  status      public.order_status not null default 'pending',
  note        text,
  total       numeric(12, 2) not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.orders (client_id);
create index on public.orders (status);

create table public.order_items (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references public.orders (id) on delete cascade,
  product_id  bigint not null references public.products (id) on delete restrict,
  qty         int not null check (qty > 0),
  unit_price  numeric(12, 2) not null,       -- copied from product_prices, never from the browser
  line_total  numeric(12, 2) generated always as (qty * unit_price) stored,
  unique (order_id, product_id)
);
create index on public.order_items (order_id);

create table public.order_history (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references public.orders (id) on delete cascade,
  changed_by  uuid references auth.users (id) on delete set null,
  old_status  public.order_status,
  new_status  public.order_status not null,
  changed_at  timestamptz not null default now()
);
create index on public.order_history (order_id);

-- ---------- Triggers --------------------------------------------------
-- 1) The price on an order line always comes from the database.
create or replace function public.set_order_item_price()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select wholesale_price into new.unit_price
  from public.product_prices where product_id = new.product_id;

  if new.unit_price is null then
    raise exception 'Product % has no price', new.product_id;
  end if;
  return new;
end;
$$;

create trigger order_items_set_price
before insert or update of product_id on public.order_items
for each row execute function public.set_order_item_price();

-- 2) Order total is recalculated automatically.
create or replace function public.recalc_order_total()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_order bigint;
begin
  if tg_op = 'DELETE' then v_order := old.order_id; else v_order := new.order_id; end if;

  update public.orders
  set total = coalesce((select sum(line_total) from public.order_items
                        where order_id = v_order), 0),
      updated_at = now()
  where id = v_order;
  return null;
end;
$$;

create trigger order_items_recalc_total
after insert or update or delete on public.order_items
for each row execute function public.recalc_order_total();

-- 3) Every status change is logged.
create or replace function public.log_order_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_history (order_id, changed_by, old_status, new_status)
    values (new.id, auth.uid(), null, new.status);
  elsif new.status is distinct from old.status then
    insert into public.order_history (order_id, changed_by, old_status, new_status)
    values (new.id, auth.uid(), old.status, new.status);
  end if;
  return null;
end;
$$;

create trigger orders_log_status
after insert or update of status on public.orders
for each row execute function public.log_order_status();

-- 4) updated_at on products / prices
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger products_touch before update on public.products
for each row execute function public.touch_updated_at();
create trigger prices_touch before update on public.product_prices
for each row execute function public.touch_updated_at();

-- ---------- Column-level privileges ----------------------------------
-- Browsers may only write the columns listed here; totals, prices and
-- roles are set by triggers or by the server.
revoke insert, update on public.profiles    from anon, authenticated;
grant  update (full_name, phone, preferred_lang) on public.profiles to authenticated;

revoke insert, update on public.orders      from anon, authenticated;
grant  insert (client_id, note)             on public.orders to authenticated;
grant  update (note, status)                on public.orders to authenticated;

revoke insert, update on public.order_items from anon, authenticated;
grant  insert (order_id, product_id, qty)   on public.order_items to authenticated;
grant  update (qty)                         on public.order_items to authenticated;

revoke insert, update, delete on public.order_history from anon, authenticated;

-- ---------- Row Level Security ----------------------------------------
alter table public.profiles                   enable row level security;
alter table public.permissions                enable row level security;
alter table public.role_permissions           enable row level security;
alter table public.user_permission_overrides  enable row level security;
alter table public.categories                 enable row level security;
alter table public.products                   enable row level security;
alter table public.product_images             enable row level security;
alter table public.product_prices             enable row level security;
alter table public.orders                     enable row level security;
alter table public.order_items                enable row level security;
alter table public.order_history              enable row level security;

-- Profiles
create policy "read own or allowed" on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or public.has_permission('users.view')
         or public.has_permission('orders.manage'));
create policy "update own basic info" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Permissions: everyone logged in can read the list, only super admin edits
create policy "read permissions" on public.permissions for select to authenticated using (true);
create policy "admin writes permissions" on public.permissions for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "admin reads role perms" on public.role_permissions for select to authenticated
  using (public.is_super_admin());
create policy "admin writes role perms" on public.role_permissions for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "admin reads overrides" on public.user_permission_overrides for select to authenticated
  using (public.is_super_admin());
create policy "admin writes overrides" on public.user_permission_overrides for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Catalog: public can read active items; managers see and edit everything
create policy "public reads active categories" on public.categories for select to anon, authenticated
  using (is_active or public.has_permission('products.manage'));
create policy "managers write categories" on public.categories for all to authenticated
  using (public.has_permission('products.manage'))
  with check (public.has_permission('products.manage'));

create policy "public reads active products" on public.products for select to anon, authenticated
  using (is_active or public.has_permission('products.manage'));
create policy "managers write products" on public.products for all to authenticated
  using (public.has_permission('products.manage'))
  with check (public.has_permission('products.manage'));

create policy "public reads images" on public.product_images for select to anon, authenticated
  using (true);
create policy "managers write images" on public.product_images for all to authenticated
  using (public.has_permission('products.manage'))
  with check (public.has_permission('products.manage'));

-- Prices: NO anon policy at all → visitors never receive prices
create policy "allowed users read prices" on public.product_prices for select to authenticated
  using (public.has_permission('prices.view') or public.has_permission('products.manage'));
create policy "managers write prices" on public.product_prices for all to authenticated
  using (public.has_permission('products.manage'))
  with check (public.has_permission('products.manage'));

-- Orders
create policy "read own or all if manager" on public.orders for select to authenticated
  using (client_id = (select auth.uid()) or public.has_permission('orders.manage'));

create policy "client creates own order" on public.orders for insert to authenticated
  with check (
    (client_id = (select auth.uid()) and public.has_permission('orders.create'))
    or public.has_permission('orders.manage'));

-- Client: may edit note or cancel, only while pending
create policy "client edits own pending order" on public.orders for update to authenticated
  using (client_id = (select auth.uid()) and status = 'pending'
         and public.has_permission('orders.edit_own_pending'))
  with check (client_id = (select auth.uid()) and status in ('pending', 'cancelled'));

-- Workers/admin: any change
create policy "manager updates orders" on public.orders for update to authenticated
  using (public.has_permission('orders.manage'))
  with check (public.has_permission('orders.manage'));

-- Order items follow their order
create policy "read items of visible orders" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

create policy "client changes items of own pending order" on public.order_items for all to authenticated
  using (exists (select 1 from public.orders o
                 where o.id = order_id and o.client_id = (select auth.uid())
                   and o.status = 'pending')
         and public.has_permission('orders.edit_own_pending'))
  with check (exists (select 1 from public.orders o
                      where o.id = order_id and o.client_id = (select auth.uid())
                        and o.status = 'pending')
              and public.has_permission('orders.edit_own_pending'));

create policy "manager changes any items" on public.order_items for all to authenticated
  using (public.has_permission('orders.manage'))
  with check (public.has_permission('orders.manage'));

create policy "read history of visible orders" on public.order_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

-- ---------- Storage: product images -----------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "managers upload product images" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.has_permission('products.manage'));
create policy "managers update product images" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.has_permission('products.manage'));
create policy "managers delete product images" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.has_permission('products.manage'));

-- ---------- Default permissions (super admin can change all of these) --
insert into public.permissions (key, description_fr, description_ar) values
  ('prices.view',              'Voir les prix de gros',                        'رؤية أسعار الجملة'),
  ('orders.create',            'Passer des commandes',                          'إنشاء الطلبيات'),
  ('orders.edit_own_pending',  'Modifier/annuler ses commandes en attente',     'تعديل/إلغاء طلبياته قيد الانتظار'),
  ('orders.manage',            'Gérer toutes les commandes',                    'إدارة جميع الطلبيات'),
  ('products.manage',          'Gérer produits, catégories, prix et images',    'إدارة المنتجات والأصناف والأسعار والصور'),
  ('users.view',               'Voir la liste des utilisateurs',                'رؤية قائمة المستخدمين'),
  ('users.create_client',      'Créer des comptes clients',                     'إنشاء حسابات الزبائن');

insert into public.role_permissions (role, permission_key, allowed) values
  ('client', 'prices.view',             true),
  ('client', 'orders.create',           true),
  ('client', 'orders.edit_own_pending', true),
  ('worker', 'prices.view',             true),
  ('worker', 'orders.manage',           true),
  ('worker', 'users.view',              true),
  ('worker', 'products.manage',         false),
  ('worker', 'users.create_client',     false);  -- enable per worker with an override
