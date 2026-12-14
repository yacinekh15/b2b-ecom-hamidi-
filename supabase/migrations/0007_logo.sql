-- =====================================================================
--  Shop logo: uploaded in Paramètres, shown on the site and printed on
--  the bon de commande.
--  File goes in the public "branding" bucket; its path is kept in
--  app_settings.logo_path (e.g. "logo-1734131234.png").
-- =====================================================================

alter table public.app_settings add column logo_path text;

insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

-- Only users allowed to edit settings can add / replace / remove the logo
create policy "settings managers upload branding" on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.has_permission('settings.manage'));
create policy "settings managers update branding" on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.has_permission('settings.manage'));
create policy "settings managers delete branding" on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.has_permission('settings.manage'));
