-- BantayAyuda · Block duplicate household registrations by name
--
-- A person registering cannot read other beneficiaries because of RLS, so
-- this small security-definer function answers one boolean: is this household
-- head name already registered in this barangay? Run in the Supabase SQL
-- Editor. Safe to re-run.

create or replace function public.household_name_exists(p_name text, p_barangay text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    nullif(btrim(coalesce(p_name, '')), '') is not null
    and exists (
      select 1
      from public.beneficiaries b
      where b.archived_at is null
        -- Case, extra spaces and leading/trailing spaces do not matter.
        and lower(regexp_replace(btrim(coalesce(b.household_head, '')), '\s+', ' ', 'g'))
          = lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g'))
        and (
          nullif(btrim(coalesce(p_barangay, '')), '') is null
          or lower(btrim(coalesce(b.barangay, ''))) = lower(btrim(p_barangay))
        )
    );
$$;

comment on function public.household_name_exists(text, text) is
  'True when a household with this head name is already registered in the barangay. Used by beneficiary sign-up to prevent duplicate accounts.';

revoke all on function public.household_name_exists(text, text) from public;
grant execute on function public.household_name_exists(text, text) to anon, authenticated;
