-- BantayAyuda · beneficiary data privacy (RA 10173)
--
-- Run once in the Supabase SQL Editor, after
-- 20261207_beneficiary_signup_household.sql. Safe to re-run.
--
-- Adds:
--   1. A consent record on profiles (timestamp + privacy notice version).
--   2. A trigger that copies the consent given at sign-up into profiles.
--   3. privacy_requests: data-subject requests from beneficiaries
--      (access, correction, erasure, objection, portability) that staff resolve.
--   4. record_my_consent(): lets an existing account accept the notice later.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Consent record
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists privacy_consent_at timestamptz,
  add column if not exists privacy_consent_version text;

comment on column public.profiles.privacy_consent_at is
  'When the account holder accepted the Data Privacy notice. NULL = no consent recorded.';
comment on column public.profiles.privacy_consent_version is
  'Version of the privacy notice that was accepted.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Copy consent from sign-up metadata into profiles
-- ─────────────────────────────────────────────────────────────────────────────
-- The trigger name sorts after on_auth_user_created (which creates the profile),
-- so the profile row already exists when this runs.
create or replace function public.record_signup_consent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_consent text := lower(coalesce(new.raw_user_meta_data->>'privacy_consent', ''));
begin
  if v_consent in ('true', 't', '1') then
    update public.profiles
       set privacy_consent_at = coalesce(
             nullif(new.raw_user_meta_data->>'privacy_consent_at', '')::timestamptz,
             now()
           ),
           privacy_consent_version = nullif(
             btrim(coalesce(new.raw_user_meta_data->>'privacy_consent_version', '')), ''
           )
     where id = new.id
       and privacy_consent_at is null;
  end if;
  return new;
exception when others then
  -- Never block sign-up because consent could not be stored.
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_consent on auth.users;
create trigger on_auth_user_created_consent
  after insert on auth.users
  for each row execute procedure public.record_signup_consent();

-- Existing accounts can accept the notice from the dashboard. SECURITY DEFINER
-- because profiles are only updatable by admins under RLS; this only touches
-- the caller's own consent columns.
create or replace function public.record_my_consent(p_version text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  update public.profiles
     set privacy_consent_at = coalesce(privacy_consent_at, now()),
         privacy_consent_version = coalesce(
           privacy_consent_version,
           nullif(btrim(p_version), '')
         )
   where id = auth.uid();
end;
$$;

revoke all on function public.record_my_consent(text) from public;
revoke all on function public.record_my_consent(text) from anon;
grant execute on function public.record_my_consent(text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Data-subject requests
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'beneficiary',
  kind text not null default 'erasure',
  message text,
  status text not null default 'open',
  admin_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'privacy_requests_kind_check'
      and conrelid = 'public.privacy_requests'::regclass
  ) then
    alter table public.privacy_requests
      add constraint privacy_requests_kind_check
      check (kind in ('access', 'correction', 'erasure', 'objection', 'portability'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'privacy_requests_status_check'
      and conrelid = 'public.privacy_requests'::regclass
  ) then
    alter table public.privacy_requests
      add constraint privacy_requests_status_check
      check (status in ('open', 'in_review', 'resolved', 'rejected'));
  end if;
end $$;

create index if not exists privacy_requests_user_idx
  on public.privacy_requests (user_id, created_at desc);
create index if not exists privacy_requests_open_idx
  on public.privacy_requests (created_at desc)
  where status in ('open', 'in_review');

alter table public.privacy_requests enable row level security;

drop policy if exists "read own privacy requests" on public.privacy_requests;
create policy "read own privacy requests" on public.privacy_requests
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "create own privacy requests" on public.privacy_requests;
create policy "create own privacy requests" on public.privacy_requests
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "admin updates privacy requests" on public.privacy_requests;
create policy "admin updates privacy requests" on public.privacy_requests
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert on public.privacy_requests to authenticated;
grant update on public.privacy_requests to authenticated;

comment on table public.privacy_requests is
  'Data-subject requests under RA 10173, submitted from a portal and resolved by MSWDO staff.';
