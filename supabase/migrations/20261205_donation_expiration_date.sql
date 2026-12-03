-- BantayAyuda · expiry date on donations
--
-- Staff can enter the expiry date while recording or editing a donation.
-- That date is copied to the matching Inventory item, so stock shows the
-- correct expiry as soon as the donation is saved.
--
-- When an item has several dated donations, Inventory uses the earliest
-- expiry date (the next batch to go bad). Removing or archiving that batch
-- recomputes the date from the remaining donations.
--
-- Run once in the Supabase SQL Editor. Safe to re-run.

alter table public.donations
  add column if not exists expiration_date date;

comment on column public.donations.expiration_date is
  'Optional expiry date of this donated batch. The earliest active date is copied to inventory.expiration_date.';

create index if not exists donations_expiration_date_idx
  on public.donations (expiration_date)
  where expiration_date is not null;

-- Recompute the inventory expiry for one item from its active donations.
-- p_clear_stale: when no dated donation is left, clear inventory only if it
-- still holds this old date (so a manual edit in Inventory is preserved).
create or replace function public.sync_inventory_expiration(
  p_category text,
  p_item text,
  p_clear_stale date default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_earliest date;
begin
  if nullif(trim(coalesce(p_item, '')), '') is null then
    return;
  end if;

  select min(d.expiration_date)
    into v_earliest
  from public.donations d
  where trim(d.item) = trim(p_item)
    and (
      coalesce(nullif(trim(coalesce(p_category, '')), ''), '') = ''
      or coalesce(d.category, '') = ''
      or coalesce(d.category, '') = coalesce(nullif(trim(coalesce(p_category, '')), ''), '')
    )
    and coalesce(d.status, 'confirmed') = 'confirmed'
    and d.archived_at is null
    and d.expiration_date is not null;

  if v_earliest is not null then
    update public.inventory i
       set expiration_date = v_earliest
     where trim(i.item) = trim(p_item)
       and (
         coalesce(nullif(trim(coalesce(p_category, '')), ''), '') = ''
         or coalesce(i.category, '') = ''
         or coalesce(i.category, '') = coalesce(nullif(trim(coalesce(p_category, '')), ''), '')
       );
  elsif p_clear_stale is not null then
    update public.inventory i
       set expiration_date = null
     where trim(i.item) = trim(p_item)
       and i.expiration_date = p_clear_stale
       and (
         coalesce(nullif(trim(coalesce(p_category, '')), ''), '') = ''
         or coalesce(i.category, '') = ''
         or coalesce(i.category, '') = coalesce(nullif(trim(coalesce(p_category, '')), ''), '')
       );
  end if;
end;
$$;

revoke all on function public.sync_inventory_expiration(text, text, date) from public;

-- Keep the existing stock quantity logic and add expiry synchronization.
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

  -- Remove the old date when this row no longer supplies it (edited, archived
  -- or deleted). Other dated donations keep the inventory date refreshed.
  if tg_op in ('UPDATE', 'DELETE') and old.expiration_date is not null then
    if tg_op = 'DELETE'
       or new.expiration_date is distinct from old.expiration_date
       or coalesce(new.item, '') is distinct from coalesce(old.item, '')
       or coalesce(new.category, '') is distinct from coalesce(old.category, '')
       or coalesce(new.status, 'confirmed') is distinct from coalesce(old.status, 'confirmed')
       or new.archived_at is not null
    then
      perform public.sync_inventory_expiration(old.category, old.item, old.expiration_date);
    end if;
  end if;

  -- Apply the new dated donation to Inventory.
  if tg_op in ('INSERT', 'UPDATE')
     and new.expiration_date is not null
     and coalesce(new.status, 'confirmed') = 'confirmed'
     and new.archived_at is null
  then
    perform public.sync_inventory_expiration(new.category, new.item, null);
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
