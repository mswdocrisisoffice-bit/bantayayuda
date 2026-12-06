-- BantayAyuda · archive donor accounts
--
-- Run once in the Supabase SQL Editor, after the earlier migrations.
-- Safe to re-run.
--
-- Archiving hides a donor from the Donor list and blocks their portal login,
-- but keeps the account and its donation history. Restore it from Admin →
-- Archive. Permanent delete removes the login as well, while the donation
-- records stay (their donor_id is cleared).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Archive marker on every profile row
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists archived_at timestamptz;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Admins may archive and restore profile rows
-- ─────────────────────────────────────────────────────────────────────────────
drop policy if exists "admin updates profiles" on public.profiles;
create policy "admin updates profiles"
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Archive tab: permanent delete for a donor
-- ─────────────────────────────────────────────────────────────────────────────
-- The donation history is kept; only the account link is cleared. The login is
-- removed from auth.users (which cascades to profiles). The SQL editor runs as
-- postgres, so it has access to the auth schema.
create or replace function public.delete_archived_record(p_type text, p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can permanently delete archived records.';
  end if;

  case p_type
    when 'distribution' then
      delete from public.distributions where id = p_id;
      get diagnostics v_deleted = row_count;

    when 'donation' then
      update public.distributions set donation_id = null where donation_id = p_id;
      delete from public.donations where id = p_id;
      get diagnostics v_deleted = row_count;

    when 'household' then
      update public.distributions set household_id = null where household_id = p_id;
      delete from public.beneficiaries where id = p_id;
      get diagnostics v_deleted = row_count;

    when 'comment' then
      delete from public.donation_flags where id = p_id;
      get diagnostics v_deleted = row_count;

    when 'donor' then
      update public.donations set donor_id = null where donor_id = p_id;
      update public.donation_flags set donor_id = null where donor_id = p_id;
      delete from auth.users where id = p_id;
      get diagnostics v_deleted = row_count;
      -- No login left (orphan profile): remove the profile row directly.
      if v_deleted = 0 then
        delete from public.profiles where id = p_id;
        get diagnostics v_deleted = row_count;
      end if;

    else
      raise exception 'Unknown archive type: %', p_type;
  end case;

  return v_deleted;
end;
$$;

grant execute on function public.delete_archived_record(text, uuid) to authenticated;
