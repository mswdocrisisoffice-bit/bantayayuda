-- BantayAyuda · beneficiary-submitted distribution claims (QR, no e-signature)
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Beneficiaries now type their own claim in the beneficiary dashboard and get
-- a QR reference. Staff only approve or reject it in Review distributions.
-- The QR encodes the claim's serial number (BA-YYYY-XXXXXX), so no signature
-- storage is needed. Older databases may still lack that column, so add it.

-- 1. Claim code used as the QR reference and the human-readable serial number.
alter table public.distributions add column if not exists serial_number text;
create index if not exists distributions_serial_number_idx
  on public.distributions (serial_number);

-- Supabase grants these by default, but make it explicit for older projects.
grant select, insert, update on public.distributions to authenticated;

-- 2. A household may file only its own claim, and only as pending.
drop policy if exists "beneficiary submits own claim" on public.distributions;
create policy "beneficiary submits own claim" on public.distributions
  for insert to authenticated
  with check (
    auth.uid() = household_id
    and coalesce(status, 'pending') = 'pending'
  );

-- 3. Beneficiaries must be able to see the claims they filed and staff must be
--    able to approve/reject them. Recreate in case an older version of the
--    policy is still installed.
drop policy if exists "household reads own distributions" on public.distributions;
create policy "household reads own distributions" on public.distributions
  for select to authenticated
  using (auth.uid() = household_id or public.is_admin());

drop policy if exists "admin updates distributions" on public.distributions;
create policy "admin updates distributions" on public.distributions
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4. The claim form shows live stock so a household cannot claim more than is
--    on hand. The inventory table is created outside schema.sql, so guard it.
do $$
begin
  if to_regclass('public.inventory') is not null then
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public'
        and tablename = 'inventory'
        and policyname = 'authenticated reads inventory'
    ) then
      execute 'create policy "authenticated reads inventory" on public.inventory for select to authenticated using (true)';
    end if;
  end if;
end $$;

-- 5. The old signature upload policy is no longer used.
drop policy if exists "admin manages signatures" on storage.objects;

-- No policy is granted to beneficiaries for UPDATE/DELETE on distributions,
-- so once a claim is filed only staff can confirm or reject it.
