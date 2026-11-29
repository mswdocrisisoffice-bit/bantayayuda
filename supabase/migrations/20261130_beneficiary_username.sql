-- BantayAyuda · carry the registration username into the dashboard and registry
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- The username typed on the beneficiary sign-up form is stored in the auth
-- user's metadata. This migration copies it into public tables so the
-- beneficiary dashboard and the admin registry can show it without reading
-- auth.users from the browser (which RLS does not allow).

-- ── 1. Columns ──────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists username text;
alter table public.beneficiaries add column if not exists username text;

-- ── 2. New sign-ups: copy the username from the sign-up metadata ────────────
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, role, username)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    coalesce(new.raw_user_meta_data->>'role', 'donor'),
    nullif(btrim(coalesce(new.raw_user_meta_data->>'username', '')), '')
  );
  return new;
end;
$$ language plpgsql security definer;

-- ── 3. Backfill accounts created before this migration ──────────────────────
update public.profiles p
set username = nullif(btrim(coalesce(u.raw_user_meta_data->>'username', '')), '')
from auth.users u
where u.id = p.id
  and p.username is null;

update public.beneficiaries b
set username = p.username
from public.profiles p
where p.id = b.id
  and b.username is null
  and p.username is not null;

comment on column public.profiles.username is 'Username chosen at registration; shown on the beneficiary dashboard and admin registry.';
comment on column public.beneficiaries.username is 'Username chosen at registration; shown on the beneficiary dashboard and admin registry.';
