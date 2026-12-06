-- BantayAyuda · deleting a donor account
--
-- Run once in the Supabase SQL Editor, after the earlier migrations.
-- Safe to re-run.
--
-- Why this is needed: public.donations.donor_id references public.profiles(id)
-- without an ON DELETE action, so Postgres refuses to remove a donor who still
-- has donations:
--
--   Unable to delete row as it is currently referenced by a foreign key
--   constraint from the table `donations` ...
--
-- The donation itself is a record of goods that were received, so it must not
-- be deleted with the account. Instead the link to the account is cleared
-- (SET NULL). donations.donor_name keeps the display name.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Detach records when a profile is removed
-- ─────────────────────────────────────────────────────────────────────────────
-- Rebuilds the foreign keys that point at public.profiles(id) so they use
-- ON DELETE SET NULL instead of blocking the delete. Columns/tables that do
-- not exist yet are skipped, so this is safe on older deployments.
do $$
declare
  r record;
  v_targets constant text[][] := array[
    ['public.donations',     'donor_id'],
    ['public.donation_flags','donor_id'],
    ['public.distributions', 'verified_by'],
    ['public.distributions', 'assigned_by'],
    ['public.distributions', 'released_by'],
    ['public.batches',       'created_by']
  ];
  i integer;
  v_table text;
  v_column text;
begin
  for i in 1 .. array_length(v_targets, 1) loop
    v_table := v_targets[i][1];
    v_column := v_targets[i][2];

    -- Skip tables/columns that are not part of this deployment yet.
    if to_regclass(v_table) is null or not exists (
      select 1
      from pg_attribute
      where attrelid = to_regclass(v_table)
        and attname = v_column
        and not attisdropped
    ) then
      continue;
    end if;

    -- Drop whatever foreign key currently guards this column.
    for r in
      select con.conname
      from pg_constraint con
      join pg_attribute att
        on att.attrelid = con.conrelid
       and att.attnum = any (con.conkey)
      where con.contype = 'f'
        and con.conrelid = to_regclass(v_table)
        and att.attname = v_column
    loop
      execute format('alter table %s drop constraint %I', v_table, r.conname);
    end loop;

    execute format(
      'alter table %s add constraint %I foreign key (%I) references public.profiles(id) on delete set null',
      v_table,
      replace(v_table, 'public.', '') || '_' || v_column || '_fkey',
      v_column
    );
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Admin-only helper that deletes a donor account safely
-- ─────────────────────────────────────────────────────────────────────────────
-- Removes the login (auth.users cascades to profiles) but keeps the donation
-- history. Only donor accounts can be removed this way.
create or replace function public.admin_delete_donor(p_donor_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can delete a donor account.';
  end if;

  select role into v_role
  from public.profiles
  where id = p_donor_id;

  if v_role is null then
    raise exception 'Account not found.';
  end if;

  if v_role <> 'donor' then
    raise exception 'Only donor accounts can be deleted here (this account is %).', v_role;
  end if;

  -- Keep the donation records; only clear the link to the account.
  update public.donations set donor_id = null where donor_id = p_donor_id;
  update public.donation_flags set donor_id = null where donor_id = p_donor_id;

  -- Deleting the auth user cascades to public.profiles.
  delete from auth.users where id = p_donor_id;
end;
$$;

revoke all on function public.admin_delete_donor(uuid) from public;
grant execute on function public.admin_delete_donor(uuid) to authenticated;
