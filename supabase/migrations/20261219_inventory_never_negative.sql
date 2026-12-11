-- BantayAyuda · Inventory never goes below zero
--
-- Run once in the Supabase SQL Editor, after
-- 20261128_no_claim_stock_deduction.sql. Safe to re-run.
--
-- Why: correcting or archiving a confirmed donation subtracts its quantity from
-- stock. When that stock was already corrected, or the same donation was
-- adjusted twice, the row could end up negative (for example -6 packs) while
-- the card still says "Out of stock". An out-of-stock item should read 0, and
-- future adjustments must never go below zero.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Keep the old values for audit, then clamp every negative row to zero
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.inventory_quantity_repair_backup (
  id bigserial primary key,
  taken_at timestamptz not null default now(),
  snapshot jsonb not null
);

-- The SQL Editor runs as postgres, so it can write here even with RLS enabled.
alter table public.inventory_quantity_repair_backup enable row level security;

insert into public.inventory_quantity_repair_backup (snapshot)
select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb)
from public.inventory i
where i.quantity_on_hand < 0;

update public.inventory
   set quantity_on_hand = 0
 where quantity_on_hand < 0;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Stock adjustments stop at zero
-- ─────────────────────────────────────────────────────────────────────────────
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
    -- GREATEST keeps an out-of-stock row at 0 instead of a negative number.
    update public.inventory
       set quantity_on_hand = greatest(0, coalesce(quantity_on_hand, 0) + p_delta)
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Guard the table itself
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.inventory
  drop constraint if exists inventory_quantity_on_hand_nonnegative;
alter table public.inventory
  add constraint inventory_quantity_on_hand_nonnegative
  check (quantity_on_hand >= 0);
