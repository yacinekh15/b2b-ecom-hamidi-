-- =====================================================================
--  Demo catalog for local development and end-to-end tests.
--  Runs automatically after migrations on `supabase db reset`.
--  Accounts (admin, workers, clients) are created by scripts/seed-users.mts
--  through the admin-users Edge Function, not here.
-- =====================================================================

update public.app_settings set
  min_order_amount = 5000,
  company_name     = 'Grossiste Démo',
  company_address  = 'Zone d''activité, lot 12, Blida',
  company_phone    = '0550 12 34 56',
  company_legal    = 'RC 09/00-1234567 B 21 · NIF 000912345678901 · NIS 0001234567890 · AI 09123456789',
  receipt_footer   = 'Merci pour votre confiance. Livraison du dimanche au jeudi.';

insert into public.categories (name_fr, name_ar, position) values
  ('Épicerie',            'بقالة',             1),
  ('Boissons',            'مشروبات',           2),
  ('Entretien et hygiène', 'تنظيف ونظافة',     3);

-- One row per sales format: (sku, category, name fr/ar, description fr/ar,
-- unit fr/ar, format fr/ar, units per pack, price, in stock)
do $$
declare
  r record;
  v_cat bigint;
  v_pid bigint;
  v_kid bigint;
  v_pos int := 0;
begin
  for r in
    select * from (values
      ('HT-05L','Épicerie','Huile de tournesol 5 L','زيت عباد الشمس 5 ل','Huile végétale raffinée, bidon de 5 litres.','زيت نباتي مكرر، دلو 5 لترات.','bidon','دلو','À l''unité','بالوحدة',1,1250.00,true),
      ('HT-05L','Épicerie',null,null,null,null,null,null,'Carton de 4','كرتونة من 4',4,4850.00,true),
      ('HO-01L','Épicerie','Huile d''olive 1 L','زيت الزيتون 1 ل','Huile d''olive vierge extra.','زيت زيتون بكر ممتاز.','bouteille','قارورة','À l''unité','بالوحدة',1,1450.00,true),
      ('HO-01L','Épicerie',null,null,null,null,null,null,'Carton de 6','كرتونة من 6',6,8400.00,true),
      ('SC-01K','Épicerie','Sucre blanc 1 kg','سكر أبيض 1 كغ','Sucre cristallisé.','سكر بلوري.','paquet','كيس','À l''unité','بالوحدة',1,115.00,true),
      ('SC-01K','Épicerie',null,null,null,null,null,null,'Sac de 10','كيس من 10',10,1120.00,true),
      ('FR-25K','Épicerie','Farine 25 kg','فرينة 25 كغ','Farine de blé tendre, sac de 25 kg.','فرينة قمح لين، كيس 25 كغ.','sac','كيس','Sac de 25 kg','كيس 25 كغ',1,2300.00,true),
      ('CF-250','Épicerie','Café moulu 250 g','قهوة مطحونة 250 غ','Café torréfié moulu.','قهوة محمصة مطحونة.','paquet','علبة','À l''unité','بالوحدة',1,290.00,true),
      ('CF-250','Épicerie',null,null,null,null,null,null,'Carton de 20','كرتونة من 20',20,5600.00,true),
      ('PT-500','Épicerie','Pâtes spaghetti 500 g','معكرونة سباغيتي 500 غ',null,null,'paquet','كيس','Carton de 20','كرتونة من 20',20,1500.00,true),
      ('TM-400','Épicerie','Concentré de tomate 400 g','مركز الطماطم 400 غ',null,null,'boîte','علبة','À l''unité','بالوحدة',1,135.00,true),
      ('TM-400','Épicerie',null,null,null,null,null,null,'Carton de 24','كرتونة من 24',24,3100.00,true),
      ('EM-15L','Boissons','Eau minérale 1,5 L','مياه معدنية 1.5 ل','Eau minérale naturelle.','مياه معدنية طبيعية.','bouteille','قارورة','Pack de 6','حزمة من 6',6,210.00,true),
      ('JS-01L','Boissons','Jus d''orange 1 L','عصير البرتقال 1 ل',null,null,'brique','علبة','À l''unité','بالوحدة',1,180.00,true),
      ('JS-01L','Boissons',null,null,null,null,null,null,'Carton de 12','كرتونة من 12',12,2040.00,true),
      ('SD-33C','Boissons','Boisson gazeuse 33 cl','مشروب غازي 33 سل',null,null,'canette','علبة','Pack de 24','حزمة من 24',24,1680.00,true),
      ('JV-01L','Entretien et hygiène','Javel 1 L','ماء جافيل 1 ل','Eau de javel concentrée.','ماء جافيل مركز.','bouteille','قارورة','À l''unité','بالوحدة',1,120.00,true),
      ('JV-01L','Entretien et hygiène',null,null,null,null,null,null,'Carton de 12','كرتونة من 12',12,1380.00,false),
      ('LS-04K','Entretien et hygiène','Lessive poudre 4 kg','مسحوق الغسيل 4 كغ',null,null,'sac','كيس','Carton de 3','كرتونة من 3',3,3150.00,true),
      ('SV-90G','Entretien et hygiène','Savon de toilette 90 g','صابون 90 غ',null,null,'pièce','قطعة','À l''unité','بالوحدة',1,58.00,true),
      ('SV-90G','Entretien et hygiène',null,null,null,null,null,null,'Carton de 48','كرتونة من 48',48,2640.00,true),
      ('LV-01L','Entretien et hygiène','Liquide vaisselle 1 L','سائل غسيل الأواني 1 ل',null,null,'flacon','قارورة','Carton de 12','كرتونة من 12',12,1560.00,true),
      ('PH-12R','Entretien et hygiène','Papier hygiénique (12 rouleaux)','ورق صحي (12 لفة)',null,null,'paquet','رزمة','Ballot de 6','رزمة من 6',6,2700.00,true)
    ) as t(sku, cat, name_fr, name_ar, desc_fr, desc_ar, unit_fr, unit_ar, fmt_fr, fmt_ar, n, price, in_stock)
  loop
    v_pos := v_pos + 1;
    select id into v_pid from public.products where sku = r.sku;
    if v_pid is null then
      select id into v_cat from public.categories where name_fr = r.cat;
      insert into public.products (sku, category_id, name_fr, name_ar, description_fr, description_ar, base_unit_fr, base_unit_ar)
      values (r.sku, v_cat, r.name_fr, r.name_ar, r.desc_fr, r.desc_ar, r.unit_fr, r.unit_ar)
      returning id into v_pid;
    end if;
    insert into public.product_packagings (product_id, label_fr, label_ar, units_per_pack, position, in_stock)
    values (v_pid, r.fmt_fr, r.fmt_ar, r.n, v_pos, r.in_stock)
    returning id into v_kid;
    insert into public.packaging_prices (packaging_id, wholesale_price) values (v_kid, r.price);
  end loop;
end $$;
