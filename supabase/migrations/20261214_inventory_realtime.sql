-- BantayAyuda · live inventory updates
--
-- Run once in the Supabase SQL Editor, after the notifications migration.
-- Safe to re-run.
--
-- The admin Overview and Inventory screens now subscribe to inventory changes
-- through Supabase Realtime. A table must be in the supabase_realtime
-- publication before postgres_changes events are delivered.
--
-- Stock itself was already accurate in the database (sync_donation_stock ->
-- adjust_inventory_stock). This only makes the open screen update immediately
-- instead of waiting for the 30-second refresh.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'inventory'
  ) then
    alter publication supabase_realtime add table public.inventory;
  end if;
exception when undefined_object then
  -- Older/local projects may not have the realtime publication yet.
  null;
end $$;
