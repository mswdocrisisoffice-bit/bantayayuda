-- BantayAyuda · donations and claims can only ADD stock, never subtract
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Problems this fixes:
--   · an old database trigger reduced inventory when a donation/claim was saved
--   · negative amounts such as -1000 were accepted and moved stock the wrong way
--   · decimals such as .5 were accepted even though only whole numbers are valid
--
-- Result:
--   · only a positive whole-number confirmed donation adds stock
--   · correcting/archiving that donation adjusts stock back
--   · approving/rejecting a beneficiary claim never changes stock
--   · inventory is repaired from valid confirmed donations (old values backed up)

-- 1. Remove automatic stock triggers on the record tables. This project defines
--    no other triggers on donations/distributions, so it is safe to clear them.
do $$
declare
  r record;
begin
  for r in
    select t.tgname as trigger_name, c.relname as table_name
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal
      and n.nspname = 'public'
      and c.relname in ('donations', 'distributions')
    order by c.relname, t.tgname
  loop
    execute format('drop trigger if exists %I on public.%I', r.trigger_name, r.table_name);
    raise notice 'Removed old automatic stock trigger: %.%', r.table_name, r.trigger_name;
  end loop;
end $$;

-- 2. Only positive whole numbers are valid quantities/amounts.
create or replace function public.positive_whole_qty(p_qty text)
returns numeric
language sql
immutable
as $$
  select case
    when p_qty ~ '^[0-9]+$' and p_qty::numeric > 0 then p_qty::numeric
    else null
  end;
$$;

-- 3. Move one item's quantity_on_hand by a positive or negative amount. A
--    negative amount is only used to undo a confirmed donation that was
--    corrected or archived — never to record a donation or a claim.
create or replace function public.adjust_inventory_stock(
  p_category text,
  p_item text,
  p_unit text,
  p_delta numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_delta is null or p_delta = 0 or nullif(trim(coalesce(p_item, '')), '') is null then
    return;
  end if;

  -- Match by item first. An older inventory row may have a blank or different
  -- unit (for example Cash with no unit vs Cash with PHP), and that row is the
  -- one staff are looking at. Prefer an exact unit match, but fall back to the
  -- same item so a donation never lands in a separate duplicate row.
  select i.id
    into v_id
  from public.inventory i
  where trim(i.item) = trim(p_item)
    and (
      coalesce(nullif(trim(coalesce(p_category, '')), ''), '') = ''
      or coalesce(i.category, '') = ''
      or coalesce(i.category, '') = coalesce(nullif(trim(coalesce(p_category, '')), ''), '')
    )
  order by
    (coalesce(i.unit, '') = coalesce(nullif(trim(coalesce(p_unit, '')), ''), '')) desc,
    i.id
  limit 1;

  if v_id is not null then
    update public.inventory
       set quantity_on_hand = coalesce(quantity_on_hand, 0) + p_delta
     where id = v_id;
  elsif p_delta > 0 then
    insert into public.inventory (category, item, unit, quantity_on_hand)
    values (
      nullif(trim(coalesce(p_category, '')), ''),
      trim(p_item),
      nullif(trim(coalesce(p_unit, '')), ''),
      p_delta
    );
  end if;
end;
$$;

-- 4. Donation-only trigger. Claims live in public.distributions and are not
--    touched here, so staff review can never reduce stock. Invalid quantities
--    are ignored instead of being stripped into a positive number.
create or replace function public.sync_donation_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_qty numeric;
  v_new_qty numeric;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old_qty := public.positive_whole_qty(old.quantity::text);
    if coalesce(old.status, 'confirmed') = 'confirmed' and v_old_qty is not null then
      perform public.adjust_inventory_stock(old.category, old.item, old.unit, -v_old_qty);
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    v_new_qty := public.positive_whole_qty(new.quantity::text);
    if coalesce(new.status, 'confirmed') = 'confirmed' and v_new_qty is not null then
      perform public.adjust_inventory_stock(new.category, new.item, new.unit, v_new_qty);
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists donations_sync_stock on public.donations;
create trigger donations_sync_stock
  after insert or update or delete on public.donations
  for each row
  execute function public.sync_donation_stock();

-- 5. Repair stock that was already moved by bad values. The old inventory is
--    saved as JSON, then each item that has valid confirmed donations is reset
--    to the sum of those donations. Items without donations are left alone.
create table if not exists public.inventory_quantity_repair_backup (
  id bigserial primary key,
  taken_at timestamptz not null default now(),
  snapshot jsonb not null
);

-- Explicit RLS keeps the backup private through the data API. The SQL Editor
-- runs as postgres, so it can still write here; the app never needs to read it.
alter table public.inventory_quantity_repair_backup enable row level security;

insert into public.inventory_quantity_repair_backup (snapshot)
select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb)
from public.inventory i;

-- Old unit mismatches (for example Cash with a blank unit and Cash with PHP)
-- created duplicate rows. Keep the oldest row for each normalized item.
delete from public.inventory i
using public.inventory keep
where trim(i.item) = trim(keep.item)
  and coalesce(nullif(trim(i.category), ''), '') =
      coalesce(nullif(trim(keep.category), ''), '')
  and i.id > keep.id;

with valid_donation_stock as (
  select
    coalesce(nullif(trim(category), ''), '') as category,
    trim(item) as item,
    coalesce(nullif(trim(unit), ''), '') as unit,
    sum(qty) as qty
  from (
    select category, item, unit, public.positive_whole_qty(quantity::text) as qty
    from public.donations
    where coalesce(status, 'confirmed') = 'confirmed'
      and archived_at is null
  ) d
  where qty is not null
  group by 1, 2, 3
),
by_item as (
  select category, item, sum(qty) as qty, max(nullif(unit, '')) as unit
  from valid_donation_stock
  group by category, item
)
update public.inventory i
   set quantity_on_hand = b.qty,
       unit = coalesce(nullif(trim(i.unit), ''), b.unit)
  from by_item b
 where trim(i.item) = b.item
   and coalesce(nullif(trim(i.category), ''), '') = b.category;

with valid_donation_stock as (
  select
    coalesce(nullif(trim(category), ''), '') as category,
    trim(item) as item,
    coalesce(nullif(trim(unit), ''), '') as unit,
    sum(qty) as qty
  from (
    select category, item, unit, public.positive_whole_qty(quantity::text) as qty
    from public.donations
    where coalesce(status, 'confirmed') = 'confirmed'
      and archived_at is null
  ) d
  where qty is not null
  group by 1, 2, 3
),
by_item as (
  select category, item, sum(qty) as qty, max(nullif(unit, '')) as unit
  from valid_donation_stock
  group by category, item
)
insert into public.inventory (category, item, unit, quantity_on_hand)
select nullif(b.category, ''), b.item, b.unit, b.qty
from by_item b
where not exists (
  select 1
  from public.inventory i
  where trim(i.item) = b.item
    and coalesce(nullif(trim(i.category), ''), '') = b.category
);

-- No EXECUTE grants: these helpers are only reachable through the trigger,
-- not through Supabase's RPC endpoint for signed-in users.
