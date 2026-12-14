-- =====================================================================
--  dashboard_stats(): amounts (week_total, top_products.amount) are
--  returned only to users who have prices.view; others get null, so no
--  price leaves the database for them (same rule as the catalog).
-- =====================================================================

create or replace function public.dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prices boolean := public.has_permission('prices.view');
begin
  if not public.has_permission('reports.view') then
    raise exception 'Permission refusée' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'pending_orders', (select count(*) from public.orders where status = 'pending'),
    'week_orders',    (select count(*) from public.orders
                       where status <> 'cancelled' and created_at >= now() - interval '7 days'),
    'week_total',     case when not v_prices then null else (select coalesce(sum(total), 0) from public.orders
                       where status <> 'cancelled' and created_at >= now() - interval '7 days') end,
    'active_clients', (select count(*) from public.profiles where role = 'client' and is_active),
    'top_products', coalesce((
       select jsonb_agg(t) from (
         select p.id, p.name_fr, p.name_ar,
                sum(oi.qty * oi.units_per_pack) as units,
                case when v_prices then sum(oi.line_total) end as amount
         from public.order_items oi
         join public.orders o on o.id = oi.order_id
         join public.products p on p.id = oi.product_id
         where o.status <> 'cancelled' and o.created_at >= now() - interval '30 days'
         group by p.id order by sum(oi.line_total) desc, p.id limit 5) t), '[]'::jsonb),
    'inactive_clients', coalesce((
       select jsonb_agg(t) from (
         select pr.id, pr.company_name, pr.full_name, pr.username, pr.phone, max(o.created_at) as last_order
         from public.profiles pr
         left join public.orders o on o.client_id = pr.id and o.status <> 'cancelled'
         where pr.role = 'client' and pr.is_active
         group by pr.id
         having max(o.created_at) is null or max(o.created_at) < now() - interval '30 days'
         order by max(o.created_at) nulls first, pr.username limit 10) t), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.dashboard_stats() from public, anon;
grant execute on function public.dashboard_stats() to authenticated;
