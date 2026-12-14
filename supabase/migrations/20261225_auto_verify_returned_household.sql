-- BantayAyuda · auto-verify a household that moves back to Manolo Fortich
--
-- Run once in the Supabase SQL Editor after 20261224_auto_unverify_outside_manolo.sql.
-- Safe to re-run.
--
-- 20261224 unverifies a household whose barangay is outside the 22 official
-- barangays. When staff transfer that same household back to an official
-- Manolo Fortich barangay, this restores the verified status automatically.
-- It only runs for MSWDO staff, so a household cannot verify itself.

create or replace function public.auto_verify_returned_household()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and public.is_admin()
     and old.barangay is not null
     and btrim(old.barangay) <> ''
     and not public.is_manolo_barangay(old.barangay)
     and public.is_manolo_barangay(new.barangay) then
    new.verification_status := 'verified';
    new.verified_at := now();
    new.verified_by := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists auto_verify_returned_household on public.beneficiaries;
create trigger auto_verify_returned_household
  before update of barangay on public.beneficiaries
  for each row execute procedure public.auto_verify_returned_household();
