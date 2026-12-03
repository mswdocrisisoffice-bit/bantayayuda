-- BantayAyuda · create the household row at beneficiary sign-up
--
-- Run once in the Supabase SQL Editor, after the earlier migrations.
-- Safe to re-run.
--
-- Why: when email confirmation is enabled, supabase.auth.signUp returns no
-- session. The browser cannot insert the beneficiaries row without a session,
-- so the account stayed in Reports/Beneficiary registry as "Pending profile"
-- and staff had no Assign aid button for it.
--
-- Fix: the on_auth_user_created trigger now creates the household row from the
-- sign-up metadata, server-side, even before the email is confirmed. This also
-- restores the MSWDO admin access-code check (the username migration replaced
-- handle_new_user without it) and adds the missing policy that lets a
-- beneficiary update their own household details.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Columns the sign-up form sends
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists username text;

alter table public.beneficiaries
  add column if not exists username text,
  add column if not exists last_name text,
  add column if not exists first_name text,
  add column if not exists middle_name text,
  add column if not exists permanent_address text,
  add column if not exists contact_number text,
  add column if not exists family_members jsonb not null default '[]'::jsonb,
  add column if not exists is_4ps_beneficiary boolean not null default false;

comment on column public.beneficiaries.family_members is
  'Family members saved from the sign-up form or edited on the beneficiary dashboard.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Beneficiaries may edit their own household row
-- ─────────────────────────────────────────────────────────────────────────────
-- Without this policy the dashboard's "Save" looked successful but changed
-- nothing, because RLS update policies were admin-only.
drop policy if exists "beneficiary updates own household" on public.beneficiaries;
create policy "beneficiary updates own household" on public.beneficiaries
  for update to authenticated
  using (
    auth.uid() = id
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'beneficiary'
    )
  )
  with check (
    auth.uid() = id
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'beneficiary'
    )
  );

-- Keep verification staff-only. This version reads the columns through jsonb so
-- it is safe even if 20261201_verified_assigned_aid.sql was not run yet.
create or replace function public.protect_beneficiary_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (to_jsonb(new)->>'verification_status') is distinct from (to_jsonb(old)->>'verification_status')
     or (to_jsonb(new)->>'verified_at') is distinct from (to_jsonb(old)->>'verified_at')
     or (to_jsonb(new)->>'verified_by') is distinct from (to_jsonb(old)->>'verified_by') then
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. New sign-ups: profile + household row
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb;
  v_role text;
  v_code text;
  v_valid boolean := false;
  v_username text;
  v_head text;
  v_barangay text;
  v_size int := 1;
  v_members jsonb := '[]'::jsonb;
begin
  v_meta := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role := lower(coalesce(nullif(btrim(v_meta->>'role'), ''), 'donor'));
  v_code := nullif(upper(btrim(v_meta->>'admin_code')), '');
  v_username := nullif(btrim(coalesce(v_meta->>'username', '')), '');

  -- Admin sign-up still needs the one MSWDO access code. Metadata alone is
  -- never enough to grant admin access.
  if v_role = 'admin' then
    if to_regclass('public.admin_invite_codes') is null then
      raise exception 'Admin registration is not set up in this database.';
    end if;
    if v_code is null then
      raise exception 'The MSWDO access code is required to register an admin account.';
    end if;

    select true
      into v_valid
      from public.admin_invite_codes c
     where c.code = v_code
       and coalesce(c.reusable, false);

    if not coalesce(v_valid, false) then
      raise exception 'Invalid MSWDO access code.';
    end if;
  end if;

  if v_role not in ('donor', 'admin', 'beneficiary') then
    v_role := 'donor';
  end if;

  insert into public.profiles (id, email, full_name, role, username)
  values (new.id, new.email, v_meta->>'full_name', v_role, v_username)
  on conflict (id) do nothing;

  -- Create the household immediately for beneficiary accounts using the
  -- details typed on the registration form. A problem here must never stop the
  -- auth sign-up; the dashboard can still fill the row in later.
  if v_role = 'beneficiary' then
    begin
      v_head := nullif(btrim(coalesce(v_meta->>'household_head', '')), '');
      if v_head is null then
        v_head := nullif(
          concat_ws(
            ', ',
            nullif(btrim(coalesce(v_meta->>'last_name', '')), ''),
            nullif(btrim(coalesce(v_meta->>'first_name', '')), ''),
            nullif(btrim(coalesce(v_meta->>'middle_name', '')), '')
          ),
          ''
        );
      end if;
      v_head := coalesce(
        v_head,
        nullif(btrim(coalesce(v_meta->>'full_name', '')), ''),
        nullif(new.email, ''),
        'Beneficiary'
      );

      v_barangay := coalesce(
        nullif(btrim(coalesce(v_meta->>'barangay', '')), ''),
        'Unspecified'
      );

      if (v_meta->>'household_size') ~ '^[0-9]+$' then
        v_size := greatest((v_meta->>'household_size')::int, 1);
      end if;

      if jsonb_typeof(v_meta->'family_members') = 'array' then
        v_members := v_meta->'family_members';
      end if;

      insert into public.beneficiaries (
        id,
        household_head,
        last_name,
        first_name,
        middle_name,
        barangay,
        permanent_address,
        household_size,
        contact_number,
        is_4ps_beneficiary,
        family_members,
        username
      ) values (
        new.id,
        v_head,
        nullif(btrim(coalesce(v_meta->>'last_name', '')), ''),
        nullif(btrim(coalesce(v_meta->>'first_name', '')), ''),
        nullif(btrim(coalesce(v_meta->>'middle_name', '')), ''),
        v_barangay,
        nullif(btrim(coalesce(v_meta->>'permanent_address', '')), ''),
        v_size,
        nullif(btrim(coalesce(v_meta->>'contact_number', '')), ''),
        case
          when lower(coalesce(v_meta->>'is_4ps_beneficiary', '')) in ('true', 't', '1') then true
          else false
        end,
        v_members,
        v_username
      )
      on conflict (id) do nothing;
    exception when others then
      raise warning 'Could not create household for beneficiary %: %', new.id, sqlerrm;
    end;
  end if;

  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Backfill accounts that registered before this fix
-- ─────────────────────────────────────────────────────────────────────────────
-- Their original form details were never stored, so use what the account does
-- have (username/full name/email, plus any metadata). This turns "Pending
-- profile" into a real household that staff can verify and give aid to. The
-- household can complete the remaining fields from the dashboard profile tab.
--
-- Join auth.users (not left join): a profile whose auth user was already
-- deleted cannot be a household because beneficiaries.id references auth.users.
insert into public.beneficiaries (
  id,
  household_head,
  last_name,
  first_name,
  middle_name,
  barangay,
  permanent_address,
  household_size,
  contact_number,
  is_4ps_beneficiary,
  family_members,
  username
)
select
  p.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data->>'household_head'), ''),
    nullif(btrim(concat_ws(
      ', ',
      nullif(btrim(u.raw_user_meta_data->>'last_name'), ''),
      nullif(btrim(u.raw_user_meta_data->>'first_name'), ''),
      nullif(btrim(u.raw_user_meta_data->>'middle_name'), '')
    )), ''),
    nullif(btrim(p.username), ''),
    nullif(btrim(p.full_name), ''),
    nullif(p.email, ''),
    'Beneficiary'
  ),
  nullif(btrim(u.raw_user_meta_data->>'last_name'), ''),
  nullif(btrim(u.raw_user_meta_data->>'first_name'), ''),
  nullif(btrim(u.raw_user_meta_data->>'middle_name'), ''),
  coalesce(nullif(btrim(u.raw_user_meta_data->>'barangay'), ''), 'Unspecified'),
  nullif(btrim(u.raw_user_meta_data->>'permanent_address'), ''),
  case
    when (u.raw_user_meta_data->>'household_size') ~ '^[0-9]+$'
      then greatest((u.raw_user_meta_data->>'household_size')::int, 1)
    else 1
  end,
  nullif(btrim(u.raw_user_meta_data->>'contact_number'), ''),
  case
    when lower(coalesce(u.raw_user_meta_data->>'is_4ps_beneficiary', '')) in ('true', 't', '1') then true
    else false
  end,
  case
    when jsonb_typeof(u.raw_user_meta_data->'family_members') = 'array'
      then u.raw_user_meta_data->'family_members'
    else '[]'::jsonb
  end,
  nullif(btrim(p.username), '')
from public.profiles p
join auth.users u on u.id = p.id
where p.role = 'beneficiary'
  and not exists (
    select 1 from public.beneficiaries b where b.id = p.id
  )
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Hide orphan profile rows from the admin lists
-- ─────────────────────────────────────────────────────────────────────────────
-- A profile can outlive its auth user (for example after deleting a test
-- account directly in Authentication). Such a row can never log in or own a
-- household, but it used to appear in Reports/Registry as "Pending profile".
-- This function only returns accounts that still have an auth user, so the app
-- shows real registrations only.
create or replace function public.beneficiary_accounts()
returns table (
  id uuid,
  email text,
  full_name text,
  username text,
  role text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.email, p.full_name, p.username, p.role, p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.role = 'beneficiary'
    and public.is_admin();
$$;

revoke all on function public.beneficiary_accounts() from public;
revoke all on function public.beneficiary_accounts() from anon;
grant execute on function public.beneficiary_accounts() to authenticated;

comment on function public.beneficiary_accounts() is
  'Beneficiary accounts that still have an auth user. Hides orphan profile rows whose auth user was deleted.';

-- Optional check after running: should return no rows.
-- select p.id, p.email
-- from public.profiles p
-- left join public.beneficiaries b on b.id = p.id
-- where p.role = 'beneficiary' and b.id is null;
