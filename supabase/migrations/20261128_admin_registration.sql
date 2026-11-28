-- BantayAyuda · MSWDO/admin self-registration with ONE access code
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
-- Choose **Run and enable RLS** if the SQL Editor shows the RLS dialog.
--
-- Admins were previously pre-provisioned only. This lets MSWDO staff create
-- their own account from the Admin login page, but only with the single MSWDO
-- code below. There is no code generator and no list of extra codes, so the
-- registration flow stays simple and cannot be expanded from the app.

-- Remove the earlier generator/list/revoke functions if this project used
-- them. Only the one fixed code below remains valid.
drop function if exists public.create_admin_invite_code(text);
drop function if exists public.list_admin_invite_codes();
drop function if exists public.revoke_admin_invite_code(text);

create table if not exists public.admin_invite_codes (
  code text primary key,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.admin_invite_codes
  add column if not exists reusable boolean not null default false;

-- No policies for anon/authenticated: the code is only checked by the
-- security-definer trigger below. SQL Editor (postgres) can still read/write.
alter table public.admin_invite_codes enable row level security;
revoke all on public.admin_invite_codes from anon, authenticated;

-- The one and only admin registration code. It never expires.
insert into public.admin_invite_codes (code, note, reusable)
values ('MSWDO-12252026', 'MSWDO admin code', true)
on conflict (code) do update
   set reusable = true,
       note = excluded.note;

-- Drop any leftover codes from an earlier version so there is no confusion
-- about which code staff should use.
delete from public.admin_invite_codes where code <> 'MSWDO-12252026';

-- ── Only a valid code can create an admin profile ───────────────────────────
-- The signup form sends role='admin' plus admin_code in user metadata. The
-- trigger checks it before the profile is inserted; metadata alone is not
-- enough to grant admin access.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := lower(coalesce(nullif(trim(new.raw_user_meta_data->>'role'), ''), 'donor'));
  v_code text := nullif(upper(trim(new.raw_user_meta_data->>'admin_code')), '');
  v_valid boolean := false;
begin
  if v_role = 'admin' then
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

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    v_role
  );

  return new;
end;
$$;

-- The existing on_auth_user_created trigger calls this function by name, so
-- no trigger change is needed.
