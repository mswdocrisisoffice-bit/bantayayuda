-- BantayAyuda · only the 22 barangays of Manolo Fortich
--
-- Run once in the Supabase SQL Editor after 20261222_donation_date.sql.
-- Safe to re-run.
--
-- What this adds:
--   1. A normaliser + checker for the 22 official barangay names.
--   2. verify_household() refuses to verify a household outside Manolo Fortich.
--   3. Aid cannot be assigned or released to a household outside Manolo Fortich.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Barangay name matching (accents, "Brgy.", "Sto." vs "Santo")
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.manolo_barangay_key(p_name text)
returns text
language sql
immutable
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(lower(coalesce(p_name, '')), 'ñ', 'n', 'g'),
            '^(brgy|barangay)\.?[[:space:]]*', '', 'i'
          ),
          'sto\.?', 'santo', 'g'
        ),
        'sta\.?', 'santa', 'g'
      ),
      '[^a-z0-9]+', ' ', 'g'
    )
  );
$$;

create or replace function public.is_manolo_barangay(p_name text)
returns boolean
language sql
immutable
as $$
  select exists (
    select 1
    from unnest(array[
      'Agusan Canyon', 'Alae', 'Dahilayan', 'Dalirig', 'Damilag', 'Diclum',
      'Guilang-guilang', 'Kalugmanan', 'Lindaban', 'Lingion', 'Lunocan', 'Maluko',
      'Mambatangan', 'Mampayag', 'Mantibugao', 'Minsuro', 'San Miguel', 'Sankanan',
      'Santiago', 'Santo Niño', 'Tankulan', 'Ticala'
    ]) as official(name)
    where public.manolo_barangay_key(official.name) = public.manolo_barangay_key(p_name)
  );
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Verify only households inside Manolo Fortich
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.verify_household(
  p_household_id uuid,
  p_verified boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_barangay text;
begin
  if not public.is_admin() then
    raise exception 'Only MSWDO staff can verify a household.';
  end if;

  select barangay into v_barangay
  from public.beneficiaries
  where id = p_household_id;

  if not found then
    raise exception 'Household not found.';
  end if;

  if coalesce(p_verified, true) and not public.is_manolo_barangay(v_barangay) then
    raise exception
      'Household barangay "%" is not one of the 22 barangays of Manolo Fortich. Correct the barangay before verifying.',
      coalesce(nullif(btrim(v_barangay), ''), '(blank)')
      using errcode = '23514';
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
-- 3. Never assign or release aid to a household outside Manolo Fortich
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.enforce_manolo_barangay_on_aid()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_barangay text;
begin
  -- Updates only matter when aid is being released.
  if tg_op = 'UPDATE' and new.released_at is null then
    return new;
  end if;

  select barangay into v_barangay
  from public.beneficiaries
  where id = new.household_id;

  if v_barangay is not null
     and btrim(v_barangay) <> ''
     and not public.is_manolo_barangay(v_barangay) then
    raise exception
      'Household barangay "%" is not in Manolo Fortich. Aid cannot be assigned or released.',
      v_barangay
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_manolo_barangay_on_aid on public.distributions;
create trigger enforce_manolo_barangay_on_aid
  before insert or update on public.distributions
  for each row execute procedure public.enforce_manolo_barangay_on_aid();
