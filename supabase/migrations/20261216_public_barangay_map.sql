-- BantayAyuda · Public barangay aid totals
--
-- The donor and public maps cannot read beneficiaries or distributions
-- directly. Without this aggregate RPC every barangay looked underserved,
-- even after aid had been served. Run in the Supabase SQL Editor after the
-- earlier migrations. Safe to re-run.

drop function if exists public.public_barangay_map();
create function public.public_barangay_map()
returns setof jsonb
language sql
security definer
set search_path = public
as $$
  with households as (
    select
      b.barangay,
      count(*) as households
    from public.beneficiaries b
    where b.archived_at is null
      -- Deceased households cannot receive aid, so they are not part of the
      -- "still waiting" total.
      and coalesce(b.status, 'active') <> 'deceased'
    group by b.barangay
  ),
  served as (
    select
      d.barangay,
      count(distinct coalesce(
        d.household_id::text,
        nullif(btrim(coalesce(d.household_head, '')), ''),
        nullif(btrim(coalesce(d.contact_primary, '')), ''),
        d.id::text
      )) as served_households,
      count(*) as distributions
    from public.distributions d
    where d.archived_at is null
      and lower(coalesce(d.status, 'confirmed')) in ('confirmed', 'completed', 'approved', 'distributed')
    group by d.barangay
  )
  select jsonb_build_object(
    'barangay', coalesce(h.barangay, s.barangay),
    'households', coalesce(h.households, 0),
    'served_households', coalesce(s.served_households, 0),
    'distributions', coalesce(s.distributions, 0)
  )
  from households h
  full join served s on lower(btrim(coalesce(h.barangay, ''))) = lower(btrim(coalesce(s.barangay, '')))
  where coalesce(nullif(btrim(coalesce(h.barangay, s.barangay, '')), ''), '') <> '';
$$;

revoke execute on function public.public_barangay_map() from public;
grant execute on function public.public_barangay_map() to anon, authenticated;
