-- =====================================================================
--  Shop features
--   A. New permissions
--   B. Out of stock per format
--   C. First-login password change, client address
--   D. Special prices per client (discount % or fixed price per format)
--   E. Shop settings (minimum order, company info for receipts)
--   F. Delivery info on orders, order number
--   G. Ordering in one step (place_order / replace_order_items),
--      minimum order amount enforced by the database
--   H. "Commander à nouveau" (reorder)
--   I. Notifications (new order → staff, status change → client)
--   J. Dashboard numbers
-- =====================================================================

-- ---------- A. Permissions ------------------------------------------
update public.permissions
set description_fr = 'Gérer les comptes clients (créer, mot de passe, désactiver)',
    description_ar = 'إدارة حسابات الزبائن (إنشاء، كلمة السر، تعطيل)'
where key = 'users.create_client';

insert into public.permissions (key, description_fr, description_ar) values
  ('reports.view',    'Voir le tableau de bord',                    'رؤية لوحة المتابعة'),
  ('prices.clients',  'Gérer les prix spéciaux et remises clients', 'إدارة الأسعار الخاصة وتخفيضات الزبائن'),
  ('settings.manage', 'Modifier les paramètres de la boutique',     'تعديل إعدادات المتجر');

insert into public.role_permissions (role, permission_key, allowed) values
  ('worker', 'reports.view',    true),
  ('worker', 'prices.clients',  false),
  ('worker', 'settings.manage', false);

-- Permission check for any user (used by notifications). Not callable from the browser.
create or replace function public.user_has_permission(p_user uuid, p_key text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role     public.app_role;
  v_active   boolean;
  v_override boolean;
begin
  if p_user is null then return false; end if;
  select role, is_active into v_role, v_active from public.profiles where id = p_user;
  if v_role is null or not v_active then return false; end if;
  if v_role = 'super_admin' then return true; end if;
  select allowed into v_override from public.user_permission_overrides
  where user_id = p_user and permission_key = p_key;
  if found then return v_override; end if;
  return coalesce((select allowed from public.role_permissions
                   where role = v_role and permission_key = p_key), false);
end;
$$;
revoke all on function public.user_has_permission(uuid, text) from public, anon, authenticated;

create or replace function public.has_permission(p_key text)
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.user_has_permission(auth.uid(), p_key); $$;

-- ---------- B. Out of stock ------------------------------------------
alter table public.product_packagings
  add column in_stock boolean not null default true;

-- ---------- C. Profiles ----------------------------------------------
alter table public.profiles
  add column must_change_password boolean not null default true,
  add column discount_percent numeric(5, 2) not null default 0
    check (discount_percent >= 0 and discount_percent <= 100);

update public.profiles set must_change_password = false where role = 'super_admin';

grant update (address) on public.profiles to authenticated;

-- Called by the app right after supabase.auth.updateUser({ password })
create or replace function public.password_changed()
returns void
language sql security definer set search_path = ''
as $$ update public.profiles set must_change_password = false where id = auth.uid(); $$;

-- ---------- D. Special prices per client ------------------------------
create table public.client_prices (
  client_id     uuid   not null references public.profiles (id) on delete cascade,
  packaging_id  bigint not null references public.product_packagings (id) on delete cascade,
  price         numeric(12, 2) not null check (price >= 0),
  updated_at    timestamptz not null default now(),
  primary key (client_id, packaging_id)
);
alter table public.client_prices enable row level security;

create policy "client reads own special prices" on public.client_prices for select to authenticated
  using (client_id = (select auth.uid()) or public.has_permission('prices.clients'));
create policy "managers write special prices" on public.client_prices for all to authenticated
  using (public.has_permission('prices.clients'))
  with check (public.has_permission('prices.clients'));

create or replace function public.set_client_discount(p_client uuid, p_percent numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_permission('prices.clients') then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  update public.profiles set discount_percent = p_percent
  where id = p_client and role = 'client';
end;
$$;

-- Price for one client: fixed special price > discount % > normal price
create or replace function public.effective_price(p_client uuid, p_packaging bigint)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select cp.price from public.client_prices cp
     where cp.client_id = p_client and cp.packaging_id = p_packaging),
    round(pp.wholesale_price * (1 - coalesce(
      (select pr.discount_percent from public.profiles pr where pr.id = p_client), 0) / 100), 2))
  from public.packaging_prices pp
  where pp.packaging_id = p_packaging;
$$;
revoke all on function public.effective_price(uuid, bigint) from public, anon, authenticated;

-- What the catalog shows to the logged-in client
create or replace function public.my_prices()
returns table (packaging_id bigint, price numeric, base_price numeric)
language sql stable security definer set search_path = ''
as $$
  select pp.packaging_id,
         public.effective_price(auth.uid(), pp.packaging_id),
         pp.wholesale_price
  from public.packaging_prices pp
  join public.product_packagings k on k.id = pp.packaging_id and k.is_active
  join public.products p on p.id = k.product_id and p.is_active
  where public.has_permission('prices.view');
$$;

-- ---------- E. Settings ----------------------------------------------
create table public.app_settings (
  id                boolean primary key default true check (id),   -- single row
  min_order_amount  numeric(12, 2) not null default 0 check (min_order_amount >= 0),
  company_name      text,
  company_address   text,
  company_phone     text,
  company_legal     text,          -- e.g. RC / NIF / NIS / AI, shown on receipts
  receipt_footer    text,
  updated_at        timestamptz not null default now()
);
insert into public.app_settings (id) values (true);
alter table public.app_settings enable row level security;
create policy "everyone reads settings" on public.app_settings for select to anon, authenticated using (true);
create policy "admin edits settings" on public.app_settings for update to authenticated
  using (public.has_permission('settings.manage'))
  with check (public.has_permission('settings.manage'));
create trigger app_settings_touch before update on public.app_settings
for each row execute function public.touch_updated_at();

-- ---------- F. Orders: delivery + number -----------------------------
alter table public.orders
  add column delivery_address text,
  add column delivery_date    date,
  add column order_number     text generated always as ('CMD-' || lpad(id::text, 6, '0')) stored;

grant insert (delivery_address, delivery_date) on public.orders to authenticated;
grant update (delivery_address, delivery_date) on public.orders to authenticated;

-- Price + stock checks when a line is added
create or replace function public.set_order_item_price()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_client   uuid;
  v_in_stock boolean;
  v_name     text;
begin
  select o.client_id into v_client from public.orders o where o.id = new.order_id;

  select pk.product_id, pk.label_fr, pk.units_per_pack, pk.in_stock, p.name_fr
    into new.product_id, new.pack_label, new.units_per_pack, v_in_stock, v_name
  from public.product_packagings pk
  join public.products p on p.id = pk.product_id
  where pk.id = new.packaging_id and pk.is_active and p.is_active;

  if not found then
    raise exception 'Ce format n''est plus disponible (%).', new.packaging_id;
  end if;
  if not v_in_stock then
    raise exception 'Rupture de stock : % (%).', v_name, new.pack_label;
  end if;

  new.unit_price := public.effective_price(v_client, new.packaging_id);
  if new.unit_price is null then
    raise exception 'Aucun prix pour % (%).', v_name, new.pack_label;
  end if;
  return new;
end;
$$;

-- ---------- G. Minimum order, enforced at the end of each transaction ---
create or replace function public.enforce_min_order()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_order  bigint;
  v_total  numeric;
  v_status public.order_status;
  v_min    numeric;
begin
  if tg_op = 'DELETE' then v_order := old.order_id; else v_order := new.order_id; end if;

  select total, status into v_total, v_status from public.orders where id = v_order;
  if not found or v_status <> 'pending' then return null; end if;
  if public.has_permission('orders.manage') then return null; end if;   -- staff may override

  select min_order_amount into v_min from public.app_settings;
  if v_total < coalesce(v_min, 0) then
    raise exception 'Montant minimum de commande : % DA (votre total : % DA).', v_min, v_total;
  end if;
  return null;
end;
$$;

create constraint trigger order_items_min_order
after insert or update or delete on public.order_items
deferrable initially deferred
for each row execute function public.enforce_min_order();

-- Place a whole order in one step.
-- p_items: [{"packaging_id": 12, "qty": 3}, ...]
-- p_client: only for staff ordering on behalf of a client (phone orders)
create or replace function public.place_order(
  p_items            jsonb,
  p_note             text default null,
  p_delivery_address text default null,
  p_delivery_date    date default null,
  p_client           uuid default null
)
returns bigint
language plpgsql security invoker set search_path = ''
as $$
declare
  v_client uuid := coalesce(p_client, auth.uid());
  v_order  bigint;
  it       jsonb;
  n        int := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'La commande est vide.';
  end if;

  insert into public.orders (client_id, note, delivery_address, delivery_date)
  values (v_client, nullif(btrim(p_note), ''),
          coalesce(nullif(btrim(p_delivery_address), ''),
                   (select address from public.profiles where id = v_client)),
          p_delivery_date)
  returning id into v_order;

  for it in select value from jsonb_array_elements(p_items) loop
    if coalesce((it->>'qty')::int, 0) > 0 then
      insert into public.order_items (order_id, packaging_id, qty)
      values (v_order, (it->>'packaging_id')::bigint, (it->>'qty')::int);
      n := n + 1;
    end if;
  end loop;

  if n = 0 then
    raise exception 'La commande est vide.';
  end if;
  return v_order;
end;
$$;

-- Replace all lines of a pending order (client edit, or staff edit)
create or replace function public.replace_order_items(p_order bigint, p_items jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  it jsonb;
  n  int := 0;
begin
  if not exists (select 1 from public.orders where id = p_order) then
    raise exception 'Commande introuvable.';
  end if;

  delete from public.order_items where order_id = p_order;

  for it in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce((it->>'qty')::int, 0) > 0 then
      insert into public.order_items (order_id, packaging_id, qty)
      values (p_order, (it->>'packaging_id')::bigint, (it->>'qty')::int);
      n := n + 1;
    end if;
  end loop;

  if n = 0 then
    raise exception 'Une commande doit contenir au moins un produit. Pour l''annuler, utilisez « Annuler ».';
  end if;
end;
$$;

-- ---------- H. Reorder -------------------------------------------------
create or replace function public.reorder_items(p_order bigint)
returns table (packaging_id bigint, qty int, available boolean, reason text)
language sql stable security invoker set search_path = ''
as $$
  select oi.packaging_id, oi.qty,
         (k.is_active and k.in_stock and p.is_active) as available,
         case when not (k.is_active and p.is_active) then 'Plus vendu'
              when not k.in_stock then 'Rupture de stock'
         end as reason
  from public.order_items oi
  join public.product_packagings k on k.id = oi.packaging_id
  join public.products p on p.id = k.product_id
  where oi.order_id = p_order;      -- RLS: only orders the caller can see
$$;

-- ---------- I. Notifications ----------------------------------------------
create table public.notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('new_order', 'order_status', 'order_edited')),
  order_id    bigint references public.orders (id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,   -- e.g. {"status":"confirmed","number":"CMD-000124"}
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index on public.notifications (user_id, read_at);
alter table public.notifications enable row level security;

create policy "read own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_order_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, kind, order_id, data)
    select pr.id, 'new_order', new.id,
           jsonb_build_object('number', new.order_number, 'client_id', new.client_id)
    from public.profiles pr
    where pr.role in ('super_admin', 'worker') and pr.is_active
      and public.user_has_permission(pr.id, 'orders.manage');
  elsif new.status is distinct from old.status then
    if new.client_id is distinct from auth.uid() then
      -- staff changed the status → tell the client
      insert into public.notifications (user_id, kind, order_id, data)
      values (new.client_id, 'order_status', new.id,
              jsonb_build_object('number', new.order_number, 'status', new.status));
    else
      -- the client changed it (e.g. cancelled) → tell the staff
      insert into public.notifications (user_id, kind, order_id, data)
      select pr.id, 'order_status', new.id,
             jsonb_build_object('number', new.order_number, 'status', new.status, 'by_client', true)
      from public.profiles pr
      where pr.role in ('super_admin', 'worker') and pr.is_active
        and public.user_has_permission(pr.id, 'orders.manage');
    end if;
  end if;
  return null;
end;
$$;

create trigger orders_notify
after insert or update of status on public.orders
for each row execute function public.notify_order_change();

-- Live updates in the app (bell icon). Email / WhatsApp: a Database Webhook
-- on notifications INSERT calls an Edge Function that sends the message.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ---------- J. Dashboard ------------------------------------------------
create or replace function public.dashboard_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_permission('reports.view') then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'pending_orders', (select count(*) from public.orders where status = 'pending'),
    'week_orders',    (select count(*) from public.orders
                       where status <> 'cancelled' and created_at >= now() - interval '7 days'),
    'week_total',     (select coalesce(sum(total), 0) from public.orders
                       where status <> 'cancelled' and created_at >= now() - interval '7 days'),
    'top_products', coalesce((
       select jsonb_agg(t) from (
         select p.name_fr as name, sum(oi.qty * oi.units_per_pack) as units, sum(oi.line_total) as amount
         from public.order_items oi
         join public.orders o on o.id = oi.order_id
         join public.products p on p.id = oi.product_id
         where o.status <> 'cancelled' and o.created_at >= now() - interval '30 days'
         group by p.name_fr order by amount desc limit 5) t), '[]'::jsonb),
    'inactive_clients', coalesce((
       select jsonb_agg(t) from (
         select pr.id, pr.company_name, pr.username, pr.phone, max(o.created_at) as last_order
         from public.profiles pr
         left join public.orders o on o.client_id = pr.id and o.status <> 'cancelled'
         where pr.role = 'client' and pr.is_active
         group by pr.id
         having max(o.created_at) is null or max(o.created_at) < now() - interval '30 days'
         order by max(o.created_at) nulls first limit 10) t), '[]'::jsonb)
  );
end;
$$;
