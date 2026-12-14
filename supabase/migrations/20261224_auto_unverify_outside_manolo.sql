-- BantayAyuda · automatically unverify households outside Manolo Fortich
--
-- Run once in the Supabase SQL Editor after 20261223_manolo_barangay_only.sql.
-- Safe to re-run.
--
-- A household whose barangay is not one of the 22 official barangays (for
-- example, one that transferred to Cagayan de Oro) must not stay verified.
-- This migration:
--   1. lets the system clear verification for an outside barangay,
--   2. clears it automatically on insert/update of the barangay, and
--   3. cleans up rows that are already outside but still verified.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Allow the automatic unverify (and keep blocking self-verification)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.protect_beneficiary_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.verification_status is distinct from old.verification_status
     or new.verified_at is distinct from old.verified_at
     or new.verified_by is distinct from old.verified_by then
    -- Clearing verification because the household moved outside Manolo
    -- Fortich is a system action, not a person verifying themselves.
    if not public.is_admin()
       and public.is_manolo_barangay(new.barangay) then
      raise exception 'Only MSWDO staff can change household verification.';
    end if;
  end if;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Force unverified whenever the barangay is outside Manolo Fortich
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.unverify_outside_manolo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.barangay is not null
     and btrim(new.barangay) <> ''
     and not public.is_manolo_barangay(new.barangay) then
    new.verification_status := 'unverified';
    new.verified_at := null;
    new.verified_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists unverify_outside_manolo on public.beneficiaries;
create trigger unverify_outside_manolo
  before insert or update of barangay on public.beneficiaries
  for each row execute procedure public.unverify_outside_manolo();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Clean up rows that are already verified but outside Manolo Fortich
-- ─────────────────────────────────────────────────────────────────────────────
update public.beneficiaries
   set verification_status = 'unverified',
       verified_at = null,
       verified_by = null
 where barangay is not null
   and btrim(barangay) <> ''
   and not public.is_manolo_barangay(barangay)
   and (
     coalesce(verification_status, 'unverified') <> 'unverified'
     or verified_at is not null
     or verified_by is not null
   );
