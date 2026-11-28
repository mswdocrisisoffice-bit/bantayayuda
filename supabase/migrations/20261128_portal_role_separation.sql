-- BantayAyuda · keep donor and beneficiary accounts separate
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Problem: any signed-in donor could insert a row into `beneficiaries` for
-- themselves (the old insert policy only checked auth.uid() = id). That gave
-- a donor account a beneficiary household, so it could log in and file claims
-- without ever registering as a beneficiary.
--
-- Fix: beneficiary identity now requires profiles.role = 'beneficiary'. Admins
-- keep their existing access. No claim/donation stock behaviour is changed.
-- Choose **Run and enable RLS** if the SQL Editor shows the RLS dialog.

-- Supabase grants these by default; make it explicit for older projects.
grant select, insert, update on public.beneficiaries to authenticated;

-- 1. Only a real beneficiary account (or an admin) may create a household row.
drop policy if exists "beneficiary inserts own household" on public.beneficiaries;
create policy "beneficiary inserts own household" on public.beneficiaries
  for insert to authenticated
  with check (
    public.is_admin()
    or (
      auth.uid() = id
      and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role = 'beneficiary'
      )
    )
  );

-- 2. A claim can only be filed by a beneficiary account for its own household.
drop policy if exists "beneficiary submits own claim" on public.distributions;
create policy "beneficiary submits own claim" on public.distributions
  for insert to authenticated
  with check (
    auth.uid() = household_id
    and coalesce(status, 'pending') = 'pending'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'beneficiary'
    )
  );

-- 3. Messages are also tagged by role, so a donor cannot post as a beneficiary
--    (or the other way around) by guessing the other id.
drop policy if exists "donor inserts own flags" on public.donation_flags;
create policy "donor inserts own flags" on public.donation_flags
  for insert to authenticated
  with check (
    auth.uid() = donor_id
    and kind = 'donor'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'donor'
    )
  );

drop policy if exists "beneficiary inserts own flags" on public.donation_flags;
create policy "beneficiary inserts own flags" on public.donation_flags
  for insert to authenticated
  with check (
    auth.uid() = beneficiary_id
    and kind = 'beneficiary'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'beneficiary'
    )
  );

-- Optional check after running (read-only, changes nothing). Any row listed
-- here is a donor/admin account that already has a household row from the old
-- looser policy. Review before archiving; this migration does not delete data.
-- select b.id, b.household_head, b.created_at, p.role
-- from public.beneficiaries b
-- join public.profiles p on p.id = b.id
-- where p.role <> 'beneficiary'
-- order by b.created_at desc;
