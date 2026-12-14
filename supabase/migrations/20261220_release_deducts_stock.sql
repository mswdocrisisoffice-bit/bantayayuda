-- BantayAyuda · releasing aid deducts inventory
--
-- Run once in the Supabase SQL Editor, after 20261219_inventory_never_negative.sql.
-- Safe to re-run.
--
-- Before this file, inventory only changed when a donation was recorded,
-- corrected or archived. Releasing a QR to a household (distributions.released_at)
-- left the stock untouched, so the Inventory tab showed items that were already
-- handed over.
--
-- This migration:
--   1. adds distributions.stock_deducted_at (marks a row whose stock was taken)
--   2. deducts stock when released_at is set, and adds it back if the release is
--      undone or the distribution row is deleted
--   3. makes the existing return/restore functions only move stock for rows that
--      were actually deducted, so an old or unclaimed QR can never create stock
--
-- Stock never goes below zero (the inventory CHECK constraint stays valid).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Marker column
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.distributions
  add column if not exists stock_deducted_at timestamptz;

comment on column public.distributions.stock_deducted_at is
  'When this released aid was deducted from inventory. NULL = stock was never taken for this row.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Deduct on release, add back when the release is undone
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.sync_distribution_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qty numeric;
  v_inv_id uuid;
  v_was_released boolean := false;
  v_is_released boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_was_released := old.released_at is not null;
    v_is_released := new.released_at is not null;
  elsif tg_op = 'INSERT' then
    v_is_released := new.released_at is not null;
  end if;

  -- Released now (and never released before): take the items out of stock.
  if v_is_released and not v_was_released
     and new.stock_deducted_at is null
     and new.stock_returned_at is null then
    v_qty := nullif(
      regexp_replace(coalesce(new.quantity::text, ''), '[^0-9.]', '', 'g'),
      ''
    )::numeric;

    if v_qty is not null and v_qty > 0 then
      select i.id
        into v_inv_id
        from public.inventory i
       where lower(trim(i.item)) = lower(trim(new.item))
         and (
           new.category is null or trim(new.category) = ''
           or lower(trim(i.category)) = lower(trim(new.category))
         )
         and (
           new.unit is null or trim(new.unit) = ''
           or lower(trim(i.unit)) = lower(trim(new.unit))
         )
       order by i.id
       limit 1
       for update;

      if v_inv_id is not null then
        -- GREATEST keeps a row at 0 instead of breaking the non-negative CHECK.
        update public.inventory
           set quantity_on_hand = greatest(0, coalesce(quantity_on_hand, 0) - v_qty)
         where id = v_inv_id;

        new.stock_deducted_at := now();
      end if;
    end if;

  -- Release undone: put the items back.
  elsif v_was_released and not v_is_released
        and old.stock_deducted_at is not null
        and old.stock_returned_at is null then
    v_qty := nullif(
      regexp_replace(coalesce(old.quantity::text, ''), '[^0-9.]', '', 'g'),
      ''
    )::numeric;

    if v_qty is not null and v_qty > 0 then
      select i.id
        into v_inv_id
        from public.inventory i
       where lower(trim(i.item)) = lower(trim(old.item))
         and (
           old.category is null or trim(old.category) = ''
           or lower(trim(i.category)) = lower(trim(old.category))
         )
         and (
           old.unit is null or trim(old.unit) = ''
           or lower(trim(i.unit)) = lower(trim(old.unit))
         )
       order by i.id
       limit 1
       for update;

      if v_inv_id is not null then
        update public.inventory
           set quantity_on_hand = coalesce(quantity_on_hand, 0) + v_qty
         where id = v_inv_id;
      end if;
    end if;

    new.stock_deducted_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists distributions_sync_stock on public.distributions;
create trigger distributions_sync_stock
  before insert or update of released_at on public.distributions
  for each row execute function public.sync_distribution_stock();

-- Deleting a released row (permanent delete in Archive) also gives the stock back.
create or replace function public.return_distribution_stock_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qty numeric;
  v_inv_id uuid;
begin
  if old.stock_deducted_at is null or old.stock_returned_at is not null then
    return old;
  end if;

  v_qty := nullif(
    regexp_replace(coalesce(old.quantity::text, ''), '[^0-9.]', '', 'g'),
    ''
  )::numeric;

  if v_qty is null or v_qty <= 0 then
    return old;
  end if;

  select i.id
    into v_inv_id
    from public.inventory i
   where lower(trim(i.item)) = lower(trim(old.item))
     and (
       old.category is null or trim(old.category) = ''
       or lower(trim(i.category)) = lower(trim(old.category))
     )
     and (
       old.unit is null or trim(old.unit) = ''
       or lower(trim(i.unit)) = lower(trim(old.unit))
     )
   order by i.id
   limit 1
   for update;

  if v_inv_id is not null then
    update public.inventory
       set quantity_on_hand = coalesce(quantity_on_hand, 0) + v_qty
     where id = v_inv_id;
  end if;

  return old;
end;
$$;

drop trigger if exists distributions_return_stock_on_delete on public.distributions;
create trigger distributions_return_stock_on_delete
  before delete on public.distributions
  for each row execute function public.return_distribution_stock_on_delete();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Return/restore only for rows whose stock was actually deducted
-- ─────────────────────────────────────────────────────────────────────────────
-- Otherwise archiving a household would add stock for QR codes that never took
-- any, and restoring it would subtract that phantom stock again.

create or replace function public.return_distribution_stock(
  p_distribution_ids uuid[],
  p_household_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dist record;
  v_inv record;
  v_qty numeric;
  v_returned integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only staff can return items to inventory.';
  end if;

  if p_distribution_ids is null or array_length(p_distribution_ids, 1) is null then
    return jsonb_build_object('returned', 0, 'skipped', v_skipped);
  end if;

  for v_dist in
    select *
      from public.distributions
     where id = any(p_distribution_ids)
       and stock_returned_at is null
       and stock_deducted_at is not null
       and archived_at is null
     order by created_at
     for update
  loop
    v_qty := nullif(
      regexp_replace(coalesce(v_dist.quantity::text, ''), '[^0-9.]', '', 'g'),
      ''
    )::numeric;

    if v_qty is null or v_qty <= 0 then
      v_skipped := v_skipped || jsonb_build_object(
        'id', v_dist.id,
        'item', v_dist.item,
        'reason', 'invalid quantity'
      );
      continue;
    end if;

    select i.*
      into v_inv
      from public.inventory i
     where lower(trim(i.item)) = lower(trim(v_dist.item))
       and (
         v_dist.category is null or trim(v_dist.category) = ''
         or lower(trim(i.category)) = lower(trim(v_dist.category))
       )
       and (
         v_dist.unit is null or trim(v_dist.unit) = ''
         or lower(trim(i.unit)) = lower(trim(v_dist.unit))
       )
     order by i.id
     limit 1
     for update;

    if not found then
      v_skipped := v_skipped || jsonb_build_object(
        'id', v_dist.id,
        'item', v_dist.item,
        'reason', 'no matching inventory item'
      );
      continue;
    end if;

    update public.inventory
       set quantity_on_hand = coalesce(quantity_on_hand, 0) + v_qty
     where id = v_inv.id;

    update public.distributions
       set stock_returned_at = now(),
           stock_returned_for = p_household_id
     where id = v_dist.id;

    v_returned := v_returned + 1;
  end loop;

  return jsonb_build_object('returned', v_returned, 'skipped', v_skipped);
end;
$$;

grant execute on function public.return_distribution_stock(uuid[], uuid) to authenticated;

create or replace function public.restore_household_stock(p_household_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_house record;
  v_dist record;
  v_inv record;
  v_qty numeric;
  v_restored integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_shortages jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only staff can restore items to a household.';
  end if;

  select household_head, contact_number, barangay
    into v_house
    from public.beneficiaries
   where id = p_household_id;

  if not found then
    return jsonb_build_object(
      'restored', 0,
      'skipped', jsonb_build_array(jsonb_build_object('reason', 'household not found')),
      'shortages', v_shortages
    );
  end if;

  for v_dist in
    select d.*
      from public.distributions d
     where d.stock_returned_at is not null
       and d.stock_deducted_at is not null
       and d.archived_at is null
       and (
         d.stock_returned_for = p_household_id
         or (
           d.stock_returned_for is null
           and (
             d.household_id = p_household_id
             or (
               d.household_id is null
               and (
                 (
                   v_house.contact_number is not null
                   and v_house.contact_number <> ''
                   and lower(trim(d.contact_primary)) = lower(trim(v_house.contact_number))
                 )
                 or (
                   lower(trim(d.household_head)) = lower(trim(v_house.household_head))
                   and (
                     d.barangay is null or trim(d.barangay) = ''
                     or lower(trim(d.barangay)) = lower(trim(v_house.barangay))
                   )
                 )
               )
             )
           )
         )
       )
     order by d.created_at
     for update
  loop
    v_qty := nullif(
      regexp_replace(coalesce(v_dist.quantity::text, ''), '[^0-9.]', '', 'g'),
      ''
    )::numeric;

    if v_qty is null or v_qty <= 0 then
      v_skipped := v_skipped || jsonb_build_object(
        'id', v_dist.id,
        'item', v_dist.item,
        'reason', 'invalid quantity'
      );
      continue;
    end if;

    select i.*
      into v_inv
      from public.inventory i
     where lower(trim(i.item)) = lower(trim(v_dist.item))
       and (
         v_dist.category is null or trim(v_dist.category) = ''
         or lower(trim(i.category)) = lower(trim(v_dist.category))
       )
       and (
         v_dist.unit is null or trim(v_dist.unit) = ''
         or lower(trim(i.unit)) = lower(trim(v_dist.unit))
       )
     order by i.id
     limit 1
     for update;

    if not found then
      v_skipped := v_skipped || jsonb_build_object(
        'id', v_dist.id,
        'item', v_dist.item,
        'reason', 'no matching inventory item'
      );
      continue;
    end if;

    if coalesce(v_inv.quantity_on_hand, 0) < v_qty then
      v_shortages := v_shortages || jsonb_build_object(
        'item', v_dist.item,
        'needed', v_qty,
        'on_hand', coalesce(v_inv.quantity_on_hand, 0)
      );
    end if;

    update public.inventory
       set quantity_on_hand = greatest(0, coalesce(quantity_on_hand, 0) - v_qty)
     where id = v_inv.id;

    update public.distributions
       set stock_returned_at = null,
           stock_returned_for = null
     where id = v_dist.id;

    v_restored := v_restored + 1;
  end loop;

  return jsonb_build_object(
    'restored', v_restored,
    'skipped', v_skipped,
    'shortages', v_shortages
  );
end;
$$;

grant execute on function public.restore_household_stock(uuid) to authenticated;
