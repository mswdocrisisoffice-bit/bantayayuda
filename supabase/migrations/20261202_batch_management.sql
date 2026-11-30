-- BantayAyuda · Batch Management (admin / MSWDO only)
--
-- Run once in the Supabase SQL Editor, after the earlier migrations. Safe to re-run.
--
-- A batch groups confirmed donations and verified households for one
-- distribution event. It creates the same QR-bearing aid records used by the
-- registry, then staff scan those QRs in Release aid. Duplicate guards stop the
-- same donation or household from being planned twice while a batch is active.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Batch tables
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  batch_number text not null unique,
  name text not null,
  barangay text,
  distribution_date date,
  status text not null default 'pending',
  notes text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'batches_status_check'
      and conrelid = 'public.batches'::regclass
  ) then
    alter table public.batches
      add constraint batches_status_check
      check (status in ('pending', 'ongoing', 'completed'));
  end if;
end $$;

create table if not exists public.batch_donations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  donation_id uuid not null references public.donations(id),
  quantity_per_household integer not null default 1,
  created_at timestamptz not null default now(),
  constraint batch_donations_batch_donation_key unique (batch_id, donation_id)
);

create table if not exists public.batch_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  household_id uuid not null references public.beneficiaries(id),
  distribution_id uuid references public.distributions(id),
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint batch_beneficiaries_batch_household_key unique (batch_id, household_id)
);

-- Link the aid records to their batch so the release console and reports can
-- trace a QR back to the planned distribution event.
alter table public.distributions
  add column if not exists batch_id uuid references public.batches(id);

create index if not exists batch_donations_batch_idx
  on public.batch_donations (batch_id);
create index if not exists batch_beneficiaries_batch_idx
  on public.batch_beneficiaries (batch_id);
create index if not exists distributions_batch_idx
  on public.distributions (batch_id)
  where batch_id is not null;

comment on table public.batches is
  'A planned MSWDO distribution event with donations, households, date and barangay.';
comment on column public.batch_donations.quantity_per_household is
  'Quantity of this donated item given to each household in the batch.';
comment on column public.batch_beneficiaries.distribution_id is
  'The QR-bearing aid record created for this household in this batch.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Duplicate guards (server side, so they also hold outside the UI)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.prevent_active_batch_donation_duplicate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
      from public.batch_donations bd
      join public.batches b on b.id = bd.batch_id
     where bd.donation_id = new.donation_id
       and bd.batch_id <> new.batch_id
       and coalesce(b.status, 'pending') <> 'completed'
  ) then
    raise exception 'This donation is already in another active batch.';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_active_batch_donation_duplicate on public.batch_donations;
create trigger prevent_active_batch_donation_duplicate
  before insert on public.batch_donations
  for each row execute procedure public.prevent_active_batch_donation_duplicate();

create or replace function public.prevent_active_batch_household_duplicate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
      from public.batch_beneficiaries bb
      join public.batches b on b.id = bb.batch_id
     where bb.household_id = new.household_id
       and bb.batch_id <> new.batch_id
       and coalesce(b.status, 'pending') <> 'completed'
  ) then
    raise exception 'This household is already in another active batch.';
  end if;

  -- An unreleased QR is fine once it has been moved into this batch: the form
  -- reuses it instead of creating a second QR for the same household. Aid that
  -- is still outside this batch must be released or included first.
  if exists (
    select 1
      from public.distributions d
     where d.household_id = new.household_id
       and coalesce(d.status, 'confirmed') = 'confirmed'
       and d.released_at is null
       and d.archived_at is null
       and (d.batch_id is null or d.batch_id <> new.batch_id)
  ) then
    raise exception 'This household still has unreleased aid outside this batch. Include its existing QR or release it first.';
  end if;

  return new;
end;
$$;

drop trigger if exists prevent_active_batch_household_duplicate on public.batch_beneficiaries;
create trigger prevent_active_batch_household_duplicate
  before insert on public.batch_beneficiaries
  for each row execute procedure public.prevent_active_batch_household_duplicate();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. RLS — only MSWDO staff can see, create or update batches
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.batches enable row level security;
alter table public.batch_donations enable row level security;
alter table public.batch_beneficiaries enable row level security;

drop policy if exists "admin manages batches" on public.batches;
create policy "admin manages batches" on public.batches
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "admin manages batch donations" on public.batch_donations;
create policy "admin manages batch donations" on public.batch_donations
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "admin manages batch beneficiaries" on public.batch_beneficiaries;
create policy "admin manages batch beneficiaries" on public.batch_beneficiaries
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
