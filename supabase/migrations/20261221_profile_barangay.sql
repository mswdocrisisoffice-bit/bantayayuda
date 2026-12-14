-- BantayAyuda · store a donor's barangay on their profile
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Donor sign-up now asks for a barangay. Profiles had no such column, so the
-- donor registry could only show a barangay when the donor already had a
-- donation record. This adds the column and copies the value from the sign-up
-- metadata (the same way the username and consent are stored).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Column
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists barangay text;

comment on column public.profiles.barangay is
  'Barangay chosen at registration (donors now; others when available).';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Copy the barangay from sign-up metadata
-- ─────────────────────────────────────────────────────────────────────────────
-- Runs after on_auth_user_created, which creates the profile row.
create or replace function public.record_signup_barangay()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set barangay = nullif(btrim(coalesce(new.raw_user_meta_data->>'barangay', '')), '')
   where id = new.id
     and barangay is null;
  return new;
exception when others then
  -- Never block sign-up because the barangay could not be stored.
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_barangay on auth.users;
create trigger on_auth_user_created_barangay
  after insert on auth.users
  for each row execute procedure public.record_signup_barangay();
