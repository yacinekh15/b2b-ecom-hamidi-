-- =====================================================================
--  1. Price history: every price change is recorded automatically
--     (normal prices and special client prices), with who and when.
--  2. Smart search: tolerant to typos, accents and Arabic spelling
--     variants; searches name (FR/AR), reference and description.
-- =====================================================================

-- ---------- 1. Price history ------------------------------------------
create table public.price_history (
  id            bigint generated always as identity primary key,
  packaging_id  bigint not null references public.product_packagings (id) on delete cascade,
  client_id     uuid references public.profiles (id) on delete cascade,  -- null = normal price
  old_price     numeric(12, 2),                                         -- null = first price
  new_price     numeric(12, 2),                                         -- null = special price removed
  changed_by    uuid references auth.users (id) on delete set null,
  changed_at    timestamptz not null default now()
);
create index on public.price_history (packaging_id, changed_at desc);
create index on public.price_history (client_id, changed_at desc);

alter table public.price_history enable row level security;
create policy "managers read price history" on public.price_history for select to authenticated
  using (
    (client_id is null and public.has_permission('products.manage'))
    or (client_id is not null and public.has_permission('prices.clients')));
revoke insert, update, delete on public.price_history from anon, authenticated;   -- written by triggers only

create or replace function public.log_price_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'packaging_prices' then
    if tg_op = 'INSERT' then
      insert into public.price_history (packaging_id, old_price, new_price, changed_by)
      values (new.packaging_id, null, new.wholesale_price, auth.uid());
    elsif new.wholesale_price is distinct from old.wholesale_price then
      insert into public.price_history (packaging_id, old_price, new_price, changed_by)
      values (new.packaging_id, old.wholesale_price, new.wholesale_price, auth.uid());
    end if;
  else  -- client_prices
    if tg_op = 'INSERT' then
      insert into public.price_history (packaging_id, client_id, old_price, new_price, changed_by)
      values (new.packaging_id, new.client_id, null, new.price, auth.uid());
    elsif tg_op = 'UPDATE' then
      if new.price is distinct from old.price then
        insert into public.price_history (packaging_id, client_id, old_price, new_price, changed_by)
        values (new.packaging_id, new.client_id, old.price, new.price, auth.uid());
      end if;
    else
      insert into public.price_history (packaging_id, client_id, old_price, new_price, changed_by)
      values (old.packaging_id, old.client_id, old.price, null, auth.uid());
    end if;
  end if;
  return null;
end;
$$;

create trigger packaging_prices_history
after insert or update on public.packaging_prices
for each row execute function public.log_price_change();

create trigger client_prices_history
after insert or update or delete on public.client_prices
for each row execute function public.log_price_change();

-- Current prices become the first line of history
insert into public.price_history (packaging_id, old_price, new_price, changed_at)
select packaging_id, null, wholesale_price, updated_at from public.packaging_prices;

-- ---------- 2. Smart search -------------------------------------------
create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm  with schema extensions;

-- Same spelling rules for the text and the query:
--   lower case, no accents (é→e), Arabic: no diacritics/tatweel,
--   أ إ آ → ا, ى → ي, ة → ه, Arabic digits → 0-9
create or replace function public.normalize_search(p text)
returns text
language sql immutable parallel safe set search_path = ''
as $$
  select btrim(regexp_replace(
    translate(
      regexp_replace(
        extensions.unaccent('extensions.unaccent'::regdictionary, lower(coalesce(p, ''))),
        '[ً-ْـ]', '', 'g'),
      'أإآىة٠١٢٣٤٥٦٧٨٩',
      'ااايه0123456789'),
    '\s+', ' ', 'g'));
$$;

alter table public.products add column search_text text not null default '';

create or replace function public.products_set_search_text()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.search_text := public.normalize_search(concat_ws(' ',
    new.sku, new.name_fr, new.name_ar, new.description_fr, new.description_ar));
  return new;
end;
$$;

create trigger products_search_text
before insert or update of sku, name_fr, name_ar, description_fr, description_ar on public.products
for each row execute function public.products_set_search_text();

update public.products set search_text = public.normalize_search(concat_ws(' ',
  sku, name_fr, name_ar, description_fr, description_ar));

create index products_search_trgm on public.products
  using gin (search_text extensions.gin_trgm_ops);

-- Returns matching products, best first.
-- Exact reference > name starts with the query > contains it > close spelling.
create or replace function public.search_products(p_query text, p_limit int default 30)
returns table (product_id bigint, score real)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  q text := public.normalize_search(p_query);
begin
  if length(q) < 2 then
    return;
  end if;

  return query
  select p.id,
         (case when lower(p.sku) = q then 3
               when p.search_text like q || '%' then 2
               when p.search_text like '%' || q || '%' then 1
               else 0 end
          + extensions.word_similarity(q, p.search_text))::real as score
  from public.products p                      -- RLS: visitors only see active products
  where p.search_text like '%' || q || '%'
     or extensions.word_similarity(q, p.search_text) >= 0.35
  order by score desc, p.name_fr
  limit least(greatest(p_limit, 1), 100);
end;
$$;
