-- =====================================================================
--  0012 — Photos and logo on Cloudflare R2
--
--  * product_images.storage_path now holds the R2 key of the large photo
--    ("products/{product_id}/{uuid}.webp"); older rows keep their
--    Supabase Storage path ("{product_id}/{uuid}.webp") and are still shown.
--  * thumb_path: R2 key of the small photo used in lists ("…_thumb.webp").
--  * original_name: file name the photo came from, unique per product, so a
--    bulk upload that was interrupted can be dropped again and skip what is
--    already there.
--  * products_without_photo_count(): the "Sans photo" counter.
--  * app_settings.logo_path: "branding/logo-….png" on R2 (older values,
--    "logo-….png", are in the Supabase "branding" bucket).
-- =====================================================================

alter table public.product_images
  add column if not exists thumb_path    text,
  add column if not exists original_name text;

alter table public.product_images
  add constraint product_images_original_name_key unique (product_id, original_name);

-- Active or not: staff fill the gaps on every product
create or replace function public.products_without_photo_count()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)
  from public.products p
  where not exists (select 1 from public.product_images i where i.product_id = p.id);
$$;
revoke all on function public.products_without_photo_count() from public, anon;
grant execute on function public.products_without_photo_count() to authenticated;
