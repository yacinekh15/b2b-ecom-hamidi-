-- =====================================================================
--  Product editor (milestone 6)
--
--  1) Storage: staff who may write a bucket may also READ its rows in
--     storage.objects. Without a SELECT policy the Storage API cannot
--     delete or replace a file (it looks the object up first), so
--     "Supprimer" on a photo or on the logo failed with 403.
--
--  2) public.save_product(): saves a product, its sales formats and their
--     prices in ONE transaction (all or nothing), with checks that return
--     plain French messages. Runs with the caller's rights: RLS
--     ("managers write …", products.manage) still applies.
--
--     p_product: { id?, updated_at?, sku, category_id, name_fr, name_ar,
--                  description_fr, description_ar, base_unit_fr,
--                  base_unit_ar, is_active }
--       updated_at = the value shown in the editor; if the product changed
--       since, nothing is saved (someone else saved it in between).
--     p_formats: [{ id?, label_fr, label_ar, units_per_pack, price,
--                   is_active, in_stock }] in display order.
--       Existing formats missing from the list are deleted, unless they
--       appear in orders: then the save is refused and the user is told
--       to untick "Visible" instead.
--
--     Errors: message in French, DETAIL = a short code the app translates,
--     HINT = the value concerned (reference, format name…).
-- =====================================================================

create policy "managers read product images" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and public.has_permission('products.manage'));

create policy "settings managers read branding" on storage.objects for select to authenticated
  using (bucket_id = 'branding' and public.has_permission('settings.manage'));


create or replace function public.save_product(p_product jsonb, p_formats jsonb)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id       bigint := nullif(p_product->>'id', '')::bigint;
  v_sku      text   := nullif(btrim(p_product->>'sku'), '');
  v_name_fr  text   := nullif(btrim(p_product->>'name_fr'), '');
  v_name_ar  text   := nullif(btrim(p_product->>'name_ar'), '');
  v_cat      bigint := nullif(p_product->>'category_id', '')::bigint;
  v_seen     text[] := '{}';
  v_keep     bigint[] := '{}';
  v_used     text;
  f          jsonb;
  i          int := 0;
  v_fid      bigint;
  v_label    text;
  v_units    int;
  v_price    numeric;
begin
  if not public.has_permission('products.manage') then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;

  -- ---------- checks ---------------------------------------------------
  if v_sku is null or v_sku !~ '^[A-Za-z0-9._-]{1,40}$' then
    raise exception 'Référence invalide : lettres, chiffres, point, tiret uniquement.'
      using detail = 'sku_invalid', hint = coalesce(v_sku, '');
  end if;
  if exists (select 1 from public.products p where lower(p.sku) = lower(v_sku) and p.id is distinct from v_id) then
    raise exception 'La référence % est déjà utilisée par un autre produit.', v_sku
      using detail = 'sku_taken', hint = v_sku;
  end if;
  if v_name_fr is null or v_name_ar is null then
    raise exception 'Le nom en français et le nom en arabe sont obligatoires.' using detail = 'names_required';
  end if;
  if v_cat is not null and not exists (select 1 from public.categories c where c.id = v_cat) then
    raise exception 'Catégorie introuvable.' using detail = 'category_missing';
  end if;
  if p_formats is null or jsonb_typeof(p_formats) <> 'array' or jsonb_array_length(p_formats) = 0 then
    raise exception 'Ajoutez au moins un format de vente.' using detail = 'formats_required';
  end if;

  for f in select value from jsonb_array_elements(p_formats) loop
    v_label := nullif(btrim(f->>'label_fr'), '');
    if v_label is null then
      raise exception 'Chaque format doit avoir un nom.' using detail = 'format_name_required';
    end if;
    if lower(v_label) = any (v_seen) then
      raise exception 'Le format « % » apparaît deux fois.', v_label
        using detail = 'format_duplicate', hint = v_label;
    end if;
    v_seen := v_seen || lower(v_label);
    if coalesce(f->>'units_per_pack', '') !~ '^[1-9][0-9]{0,5}$' then
      raise exception '« Contient » doit être un nombre entier supérieur à 0 (format « % »).', v_label
        using detail = 'units_invalid', hint = v_label;
    end if;
    if coalesce(f->>'price', '') !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
      raise exception 'Prix invalide pour le format « % ».', v_label
        using detail = 'price_invalid', hint = v_label;
    end if;
  end loop;

  -- ---------- product --------------------------------------------------
  if v_id is null then
    insert into public.products
      (sku, category_id, name_fr, name_ar, description_fr, description_ar, base_unit_fr, base_unit_ar, is_active)
    values
      (v_sku, v_cat, v_name_fr, v_name_ar,
       nullif(btrim(p_product->>'description_fr'), ''), nullif(btrim(p_product->>'description_ar'), ''),
       coalesce(nullif(btrim(p_product->>'base_unit_fr'), ''), 'unité'),
       coalesce(nullif(btrim(p_product->>'base_unit_ar'), ''), 'وحدة'),
       coalesce((p_product->>'is_active')::boolean, true))
    returning id into v_id;
  else
    perform 1 from public.products p where p.id = v_id for update;
    if not found then
      raise exception 'Produit introuvable.' using detail = 'not_found';
    end if;
    if nullif(p_product->>'updated_at', '') is not null
       and (select p.updated_at from public.products p where p.id = v_id) <> (p_product->>'updated_at')::timestamptz then
      raise exception 'Ce produit a été modifié par quelqu''un d''autre entre-temps.' using detail = 'changed';
    end if;
    update public.products p set
      sku            = v_sku,
      category_id    = v_cat,
      name_fr        = v_name_fr,
      name_ar        = v_name_ar,
      description_fr = nullif(btrim(p_product->>'description_fr'), ''),
      description_ar = nullif(btrim(p_product->>'description_ar'), ''),
      base_unit_fr   = coalesce(nullif(btrim(p_product->>'base_unit_fr'), ''), 'unité'),
      base_unit_ar   = coalesce(nullif(btrim(p_product->>'base_unit_ar'), ''), 'وحدة'),
      is_active      = coalesce((p_product->>'is_active')::boolean, p.is_active),
      updated_at     = now()
    where p.id = v_id;
  end if;

  -- ---------- formats: which existing ones stay ------------------------
  for f in select value from jsonb_array_elements(p_formats) loop
    v_fid := nullif(f->>'id', '')::bigint;
    if v_fid is not null then
      if not exists (select 1 from public.product_packagings k where k.id = v_fid and k.product_id = v_id) then
        raise exception 'Format introuvable pour ce produit.' using detail = 'format_missing';
      end if;
      v_keep := v_keep || v_fid;
    end if;
  end loop;

  select k.label_fr into v_used
  from public.product_packagings k
  where k.product_id = v_id and not (k.id = any (v_keep))
    and exists (select 1 from public.order_items oi where oi.packaging_id = k.id)
  limit 1;
  if v_used is not null then
    raise exception 'Le format « % » figure dans des commandes : il ne peut pas être supprimé. Décochez « Visible » pour le masquer.', v_used
      using detail = 'format_in_orders', hint = v_used;
  end if;

  delete from public.product_packagings k where k.product_id = v_id and not (k.id = any (v_keep));

  -- Free the names first, so two formats can swap names in one save
  update public.product_packagings k set label_fr = '~' || k.id::text
  where k.product_id = v_id and k.id = any (v_keep);

  -- ---------- formats: save in order -----------------------------------
  for f in select value from jsonb_array_elements(p_formats) loop
    v_fid   := nullif(f->>'id', '')::bigint;
    v_label := btrim(f->>'label_fr');
    v_units := (f->>'units_per_pack')::int;
    v_price := (f->>'price')::numeric;

    if v_fid is null then
      insert into public.product_packagings (product_id, label_fr, label_ar, units_per_pack, position, is_active, in_stock)
      values (v_id, v_label, coalesce(nullif(btrim(f->>'label_ar'), ''), v_label), v_units, i,
              coalesce((f->>'is_active')::boolean, true), coalesce((f->>'in_stock')::boolean, true))
      returning id into v_fid;
    else
      update public.product_packagings k set
        label_fr       = v_label,
        label_ar       = coalesce(nullif(btrim(f->>'label_ar'), ''), v_label),
        units_per_pack = v_units,
        position       = i,
        is_active      = coalesce((f->>'is_active')::boolean, k.is_active),
        in_stock       = coalesce((f->>'in_stock')::boolean, k.in_stock)
      where k.id = v_fid;
    end if;

    insert into public.packaging_prices (packaging_id, wholesale_price)
    values (v_fid, v_price)
    on conflict (packaging_id) do update set wholesale_price = excluded.wholesale_price, updated_at = now()
    where public.packaging_prices.wholesale_price is distinct from excluded.wholesale_price;

    i := i + 1;
  end loop;

  return v_id;
end;
$$;

revoke all on function public.save_product(jsonb, jsonb) from public, anon;
grant execute on function public.save_product(jsonb, jsonb) to authenticated;
