-- BantayAyuda · verified households, staff-assigned aid, and QR release
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Old flow: the beneficiary picked an item in their dashboard and staff
-- approved/rejected that claim in Review distributions.
-- New flow: the beneficiary only keeps their household details up to date.
-- Staff verify the household in the registry, assign the item + donation
-- there, and the beneficiary sees the QR immediately. Staff scan that QR in
-- Release aid to record the actual hand-over.
--
-- No stock is deducted here. Inventory still changes only when a confirmed
-- donation (or its correction/archive) is recorded.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Verification flag on the household
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.beneficiaries
  add column if not exists verification_status text not null default 'unverified',
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references public.profiles(id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'beneficiaries_verification_status_check'
      and conrelid = 'public.beneficiaries'::regclass
  ) then
    alter table public.beneficiaries
      add constraint beneficiaries_verification_status_check
      check (verification_status in ('unverified', 'verified'));
  end if;
end $$;

comment on column public.beneficiaries.verification_status is
  'Set by MSWDO staff after checking the household. Only verified households can be assigned aid.';

-- Household details used by the verification step. Older databases may already
-- have these; adding them here keeps a fresh install consistent with the app.
alter table public.beneficiaries
  add column if not exists last_name text,
  add column if not exists first_name text,
  add column if not exists middle_name text,
  add column if not exists contact_number text,
  add column if not exists phone text,
  add column if not exists permanent_address text,
  add column if not exists family_members jsonb not null default '[]'::jsonb,
  add column if not exists is_4ps_beneficiary boolean not null default false;

-- Beneficiaries may still edit their own contact details, but must never be
-- able to verify themselves through a direct table update.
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
    if not public.is_admin() then
      raise exception 'Only MSWDO staff can change household verification.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_beneficiary_verification on public.beneficiaries;
create trigger protect_beneficiary_verification
  before update on public.beneficiaries
  for each row execute procedure public.protect_beneficiary_verification();

-- Single entry point used by the registry's Verify button.
create or replace function public.verify_household(
  p_household_id uuid,
  p_verified boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only MSWDO staff can verify a household.';
  end if;

  if not exists (select 1 from public.beneficiaries where id = p_household_id) then
    raise exception 'Household not found.';
  end if;

  update public.beneficiaries
     set verification_status = case when coalesce(p_verified, true) then 'verified' else 'unverified' end,
         verified_at = case when coalesce(p_verified, true) then now() else null end,
         verified_by = case when coalesce(p_verified, true) then auth.uid() else null end
   where id = p_household_id;
end;
$$;

revoke all on function public.verify_household(uuid, boolean) from public;
revoke all on function public.verify_household(uuid, boolean) from anon;
grant execute on function public.verify_household(uuid, boolean) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Audit columns on the aid record
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.distributions
  add column if not exists assigned_by uuid references public.profiles(id),
  add column if not exists released_at timestamptz,
  add column if not exists released_by uuid references public.profiles(id),
  add column if not exists barangay text,
  add column if not exists contact_primary text,
  add column if not exists permanent_address text,
  add column if not exists category text,
  add column if not exists unit text,
  add column if not exists head_last_name text,
  add column if not exists head_first_name text,
  add column if not exists head_middle_name text,
  add column if not exists family_members jsonb not null default '[]'::jsonb,
  add column if not exists is_4ps_beneficiary boolean not null default false,
  add column if not exists date_registered date;

-- Category/unit are used when staff pick the donated item as an aid source.
alter table public.donations
  add column if not exists category text,
  add column if not exists unit text;

comment on column public.distributions.assigned_by is
  'Staff member who verified the household and assigned this item + donation.';
comment on column public.distributions.released_at is
  'Set when staff scan the beneficiary QR and hand over the aid. The QR is the release confirmation.';

create index if not exists distributions_released_at_idx
  on public.distributions (released_at)
  where released_at is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. RLS: only staff create aid, and only for a verified household
-- ─────────────────────────────────────────────────────────────────────────────
-- Beneficiaries no longer submit their own claim.
drop policy if exists "beneficiary submits own claim" on public.distributions;

drop policy if exists "admin inserts distributions" on public.distributions;
create policy "admin inserts distributions" on public.distributions
  for insert to authenticated
  with check (
    public.is_admin()
    and exists (
      select 1
      from public.beneficiaries b
      where b.id = distributions.household_id
        and coalesce(b.verification_status, 'unverified') = 'verified'
    )
  );

-- Staff may still correct/archive the record (existing admin update policy).

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. QR release
-- ─────────────────────────────────────────────────────────────────────────────
-- Accepts the scanned text (BANTAYAYUDA-CLAIM:<code>) or the typed code.
-- The record stays 'confirmed' so donor reports and existing status filters
-- keep working; released_at is the proof of hand-over.
create or replace function public.release_distribution(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_row public.distributions%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only MSWDO staff can release aid.';
  end if;

  v_code := btrim(regexp_replace(v_code, '^BANTAYAYUDA-CLAIM:', '', 'i'));

  select *
    into v_row
    from public.distributions
   where upper(btrim(coalesce(serial_number, ''))) = v_code
     and archived_at is null
   limit 1;

  if not found then
    raise exception 'No aid record found for code %.', p_code;
  end if;

  if coalesce(v_row.status, 'pending') <> 'confirmed' then
    raise exception 'This aid record is % and cannot be released.', v_row.status;
  end if;

  if v_row.released_at is not null then
    raise exception 'This QR was already released on %.', v_row.released_at;
  end if;

  update public.distributions
     set released_at = now(),
         released_by = auth.uid()
   where id = v_row.id
     and released_at is null;

  if not found then
    raise exception 'This QR was already released by another staff member.';
  end if;

  select * into v_row from public.distributions where id = v_row.id;
  return to_jsonb(v_row);
end;
$$;

revoke all on function public.release_distribution(text) from public;
revoke all on function public.release_distribution(text) from anon;
grant execute on function public.release_distribution(text) to authenticated;
