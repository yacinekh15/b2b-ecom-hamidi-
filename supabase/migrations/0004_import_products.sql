-- =====================================================================
--  CSV import of products
--
--  The browser reads the CSV file and sends its rows as JSON to
--  public.import_products(). One row = one sales format of a product;
--  rows with the same "reference" belong to the same product.
--
--  Columns (header names):
--    reference*, categorie, nom_fr, nom_ar, description_fr, description_ar,
--    unite_fr, unite_ar, format_fr*, format_ar, contient*, prix*, visible
--    (* = required on every row; nom_fr / nom_ar required for a NEW product)
--
--  Safety:
--    - only users with "products.manage" (super admin, allowed workers)
--    - runs with the caller's rights, so all RLS rules still apply
--    - all or nothing: one invalid row → nothing is saved
--    - p_dry_run = true checks everything and saves nothing (preview)
-- =====================================================================

create or replace function public.import_products(
  p_rows                  jsonb,
  p_dry_run               boolean default true,
  p_hide_missing_formats  boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r           jsonb;
  i           int := 0;
  v_line      int;
  v_errors    jsonb := '[]'::jsonb;
  v_ref       text;
  v_fmt       text;
  v_n_txt     text;
  v_price_txt text;
  v_vis       text;
  v_key       text;
  v_keys      text[] := '{}';
  v_checked   text[] := '{}';
  v_prod      jsonb := '{}'::jsonb;     -- lower(reference) -> product id
  v_prod_ids  bigint[] := '{}';
  v_touched   bigint[] := '{}';
  v_pid       bigint;
  v_cid       bigint;
  v_kid       bigint;
  v_cat       text;
  v_hide      boolean;
  c_prod_new  int := 0;
  c_prod_upd  int := 0;
  c_fmt_new   int := 0;
  c_fmt_upd   int := 0;
  c_cat_new   int := 0;
  c_hidden    int := 0;
  c_space     text := '([[:space:]]|' || chr(160) || '|' || chr(8239) || ')';
begin
  if not public.has_permission('products.manage') then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return jsonb_build_object('ok', false, 'dry_run', p_dry_run, 'errors',
      jsonb_build_array(jsonb_build_object('line', 0, 'message', 'Le fichier est vide.')));
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    return jsonb_build_object('ok', false, 'dry_run', p_dry_run, 'errors',
      jsonb_build_array(jsonb_build_object('line', 0, 'message', 'Maximum 5 000 lignes par import.')));
  end if;

  -- ---------- 1) Check every row ----------------------------------------
  for r in select value from jsonb_array_elements(p_rows) loop
    i := i + 1;
    v_line      := coalesce(nullif(r->>'line', '')::int, i + 1);
    v_ref       := nullif(btrim(r->>'reference'), '');
    v_fmt       := nullif(btrim(r->>'format_fr'), '');
    v_n_txt     := regexp_replace(coalesce(r->>'contient', ''), c_space, '', 'g');
    v_price_txt := replace(regexp_replace(upper(coalesce(r->>'prix', '')), '(DA|DZD|' || c_space || ')', '', 'g'), ',', '.');
    v_vis       := lower(nullif(btrim(r->>'visible'), ''));

    if v_ref is null then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'message', 'Référence manquante.');
    elsif v_ref !~ '^[A-Za-z0-9._-]{1,40}$' then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'message',
        'Référence « ' || left(v_ref, 40) || ' » invalide : lettres, chiffres, point, tiret uniquement.');
    end if;

    if v_fmt is null then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'message', 'Format manquant (ex. : « Carton de 12 » ou « À l''unité »).');
    end if;

    if v_n_txt !~ '^[1-9][0-9]{0,5}$' then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'message', '« contient » doit être un nombre entier supérieur à 0.');
    end if;

    if v_price_txt !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'message', 'Prix invalide (ex. : 1380 ou 1380,50).');
    end if;

    if v_vis is not null and v_vis not in ('oui', 'non', 'o', 'n', '1', '0', 'true', 'false', 'yes', 'no') then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'message', '« visible » doit être oui ou non.');
    end if;

    if v_ref is not null and v_fmt is not null then
      v_key := lower(v_ref) || '|' || lower(v_fmt);
      if v_key = any (v_keys) then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'message',
          'Le format « ' || v_fmt || ' » apparaît deux fois pour la référence ' || v_ref || '.');
      else
        v_keys := v_keys || v_key;
      end if;
    end if;

    -- First line of a NEW product must carry its names
    if v_ref is not null and not (lower(v_ref) = any (v_checked)) then
      v_checked := v_checked || lower(v_ref);
      if not exists (select 1 from public.products p where lower(p.sku) = lower(v_ref))
         and (nullif(btrim(r->>'nom_fr'), '') is null or nullif(btrim(r->>'nom_ar'), '') is null) then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'message',
          'Nouveau produit ' || v_ref || ' : nom_fr et nom_ar sont obligatoires sur sa première ligne.');
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('ok', false, 'dry_run', p_dry_run, 'rows', i, 'errors', v_errors);
  end if;

  -- ---------- 2) Save (rolled back at the end if dry run) ----------------
  begin
    i := 0;
    for r in select value from jsonb_array_elements(p_rows) loop
      i := i + 1;
      v_line := coalesce(nullif(r->>'line', '')::int, i + 1);
      v_ref  := btrim(r->>'reference');
      v_pid  := (v_prod ->> lower(v_ref))::bigint;

      -- Product: created or updated once, from its first line
      if v_pid is null then
        v_cid := null;
        v_cat := nullif(btrim(r->>'categorie'), '');
        if v_cat is not null then
          select c.id into v_cid from public.categories c where lower(c.name_fr) = lower(v_cat) limit 1;
          if v_cid is null then
            insert into public.categories (name_fr, name_ar) values (v_cat, v_cat) returning id into v_cid;
            c_cat_new := c_cat_new + 1;
          end if;
        end if;

        select p.id into v_pid from public.products p where lower(p.sku) = lower(v_ref);
        if v_pid is null then
          insert into public.products
            (sku, category_id, name_fr, name_ar, description_fr, description_ar, base_unit_fr, base_unit_ar)
          values
            (v_ref, v_cid, btrim(r->>'nom_fr'), btrim(r->>'nom_ar'),
             nullif(btrim(r->>'description_fr'), ''), nullif(btrim(r->>'description_ar'), ''),
             coalesce(nullif(btrim(r->>'unite_fr'), ''), 'unité'),
             coalesce(nullif(btrim(r->>'unite_ar'), ''), 'وحدة'))
          returning id into v_pid;
          c_prod_new := c_prod_new + 1;
        else
          -- empty cells keep the current value
          update public.products p set
            category_id    = coalesce(v_cid, p.category_id),
            name_fr        = coalesce(nullif(btrim(r->>'nom_fr'), ''), p.name_fr),
            name_ar        = coalesce(nullif(btrim(r->>'nom_ar'), ''), p.name_ar),
            description_fr = coalesce(nullif(btrim(r->>'description_fr'), ''), p.description_fr),
            description_ar = coalesce(nullif(btrim(r->>'description_ar'), ''), p.description_ar),
            base_unit_fr   = coalesce(nullif(btrim(r->>'unite_fr'), ''), p.base_unit_fr),
            base_unit_ar   = coalesce(nullif(btrim(r->>'unite_ar'), ''), p.base_unit_ar)
          where p.id = v_pid;
          c_prod_upd := c_prod_upd + 1;
        end if;

        v_prod     := v_prod || jsonb_build_object(lower(v_ref), v_pid);
        v_prod_ids := v_prod_ids || v_pid;
      end if;

      -- Sales format + price
      v_fmt  := btrim(r->>'format_fr');
      v_vis  := lower(nullif(btrim(r->>'visible'), ''));
      v_hide := v_vis in ('non', 'n', '0', 'false', 'no');
      v_n_txt     := regexp_replace(coalesce(r->>'contient', ''), c_space, '', 'g');
      v_price_txt := replace(regexp_replace(upper(coalesce(r->>'prix', '')), '(DA|DZD|' || c_space || ')', '', 'g'), ',', '.');

      select k.id into v_kid from public.product_packagings k
      where k.product_id = v_pid and lower(k.label_fr) = lower(v_fmt);

      if v_kid is null then
        insert into public.product_packagings (product_id, label_fr, label_ar, units_per_pack, is_active, position)
        values (v_pid, v_fmt, coalesce(nullif(btrim(r->>'format_ar'), ''), v_fmt),
                v_n_txt::int, not coalesce(v_hide, false), i)
        returning id into v_kid;
        c_fmt_new := c_fmt_new + 1;
      else
        update public.product_packagings k set
          label_ar       = coalesce(nullif(btrim(r->>'format_ar'), ''), k.label_ar),
          units_per_pack = v_n_txt::int,
          is_active      = case when v_vis is null then k.is_active else not v_hide end
        where k.id = v_kid;
        c_fmt_upd := c_fmt_upd + 1;
      end if;

      insert into public.packaging_prices (packaging_id, wholesale_price)
      values (v_kid, v_price_txt::numeric)
      on conflict (packaging_id) do update set wholesale_price = excluded.wholesale_price;

      v_touched := v_touched || v_kid;
    end loop;

    if p_hide_missing_formats then
      update public.product_packagings k set is_active = false
      where k.product_id = any (v_prod_ids) and not (k.id = any (v_touched)) and k.is_active;
      get diagnostics c_hidden = row_count;
    end if;

    if p_dry_run then
      raise exception 'dry run' using errcode = 'IMPDR';   -- undo everything above
    end if;
  exception
    when sqlstate 'IMPDR' then
      null;
    when others then
      return jsonb_build_object('ok', false, 'dry_run', p_dry_run, 'rows', i, 'errors',
        jsonb_build_array(jsonb_build_object('line', v_line, 'message', 'Erreur à l''enregistrement : ' || sqlerrm)));
  end;

  return jsonb_build_object(
    'ok', true, 'dry_run', p_dry_run, 'rows', i, 'errors', '[]'::jsonb,
    'products_created', c_prod_new, 'products_updated', c_prod_upd,
    'formats_created', c_fmt_new, 'formats_updated', c_fmt_upd,
    'categories_created', c_cat_new, 'formats_hidden', c_hidden);
end;
$$;

revoke all on function public.import_products(jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_products(jsonb, boolean, boolean) to authenticated;
