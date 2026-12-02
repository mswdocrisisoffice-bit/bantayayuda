-- BantayAyuda · beneficiary aid limits
--
-- Run once in the Supabase SQL Editor, after the earlier migrations.
-- Safe to re-run.
--
-- The admin sets how many aid records a household may receive (for example
-- 1 per month or 3 for the whole program). A household can also have its own
-- override. The limit counts aid records that are still active, so assigned
-- QRs reserve a slot until they are released or archived. The database enforces
-- the limit when aid is assigned and again when a QR is released.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. One global setting + optional per-household override
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.aid_limit_settings (
  id boolean primary key default true,
  max_aid_per_beneficiary integer,
  limit_period text not null default 'lifetime',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint aid_limit_settings_one_row check (id),
  constraint aid_limit_settings_max_check
    check (max_aid_per_beneficiary is null or max_aid_per_beneficiary >= 1),
  constraint aid_limit_settings_period_check
    check (limit_period in ('lifetime', 'year', 'month'))
);

-- No global limit by default. Admins set one in Admin → Aid limits.
insert into public.aid_limit_settings (id, max_aid_per_beneficiary, limit_period)
values (true, null, 'lifetime')
on conflict (id) do nothing;

alter table public.beneficiaries
  add column if not exists aid_limit_override integer;

-- The limit check runs on every assignment and release, so keep its count cheap.
create index if not exists distributions_household_aid_limit_idx
  on public.distributions (household_id, released_at)
  where archived_at is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'beneficiaries_aid_limit_override_check'
      and conrelid = 'public.beneficiaries'::regclass
  ) then
    alter table public.beneficiaries
      add constraint beneficiaries_aid_limit_override_check
      check (aid_limit_override is null or aid_limit_override >= 1);
  end if;
end $$;

comment on table public.aid_limit_settings is
  'Admin-only global beneficiary aid limit. NULL max means unlimited.';
comment on column public.aid_limit_settings.limit_period is
  'lifetime, year, or month. Released aid outside the current period is not counted.';
comment on column public.beneficiaries.aid_limit_override is
  'Optional household limit that replaces the global limit. NULL follows the global setting.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. RLS — only MSWDO staff can open or change the global limit
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.aid_limit_settings enable row level security;

drop policy if exists "admin manages aid limit settings" on public.aid_limit_settings;
create policy "admin manages aid limit settings" on public.aid_limit_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update on public.aid_limit_settings to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Limit helpers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.beneficiary_aid_limit_for(p_household_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(b.aid_limit_override, s.max_aid_per_beneficiary)
    from public.beneficiaries b
    left join public.aid_limit_settings s on s.id = true
   where b.id = p_household_id;
$$;

-- Counts aid that still occupies a slot:
--   • every confirmed, non-archived assignment that has not been released yet
--   • released aid inside the current period (lifetime counts all releases)
create or replace function public.beneficiary_aid_used(p_household_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  with settings as (
    select coalesce(
      (select limit_period from public.aid_limit_settings where id = true),
      'lifetime'
    ) as limit_period
  )
  select count(*)::integer
    from public.distributions d
    cross join settings s
   where d.household_id = p_household_id
     and d.archived_at is null
     and coalesce(d.status, 'confirmed') = 'confirmed'
     and (
       d.released_at is null
       or s.limit_period = 'lifetime'
       or d.released_at >= case s.limit_period
            when 'year' then date_trunc('year', now())
            when 'month' then date_trunc('month', now())
            else '-infinity'::timestamptz
          end
     );
$$;

revoke all on function public.beneficiary_aid_limit_for(uuid) from public;
revoke all on function public.beneficiary_aid_limit_for(uuid) from anon;
revoke all on function public.beneficiary_aid_used(uuid) from public;
revoke all on function public.beneficiary_aid_used(uuid) from anon;
grant execute on function public.beneficiary_aid_limit_for(uuid) to authenticated;
grant execute on function public.beneficiary_aid_used(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Assignment guard
-- ─────────────────────────────────────────────────────────────────────────────
-- A statement-level trigger catches every row in a batch insert, including a
-- batch that creates several QRs for the same household in one statement.
create or replace function public.enforce_beneficiary_aid_limit_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household_id uuid;
  v_limit integer;
  v_used integer;
begin
  for v_household_id in
    select distinct household_id
      from inserted
     where household_id is not null
       and archived_at is null
       and coalesce(status, 'confirmed') = 'confirmed'
     order by household_id
  loop
    -- Serialize assignments per household so two staff members cannot both
    -- pass the check and exceed the limit at the same time.
    perform pg_advisory_xact_lock(hashtextextended(v_household_id::text, 0));

    v_limit := public.beneficiary_aid_limit_for(v_household_id);
    if v_limit is not null then
      v_used := public.beneficiary_aid_used(v_household_id);
      if v_used > v_limit then
        raise exception
          'Aid limit reached for this household (% of %). Archive an unreleased aid record or raise the limit in Aid limits.',
          v_used, v_limit
          using errcode = 'check_violation';
      end if;
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists enforce_beneficiary_aid_limit_on_insert on public.distributions;
create trigger enforce_beneficiary_aid_limit_on_insert
  after insert on public.distributions
  referencing new table as inserted
  for each statement execute procedure public.enforce_beneficiary_aid_limit_on_insert();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. QR release guard
-- ─────────────────────────────────────────────────────────────────────────────
-- Keep the existing release behaviour, but check the limit again in case the
-- admin lowered the limit after the QR was assigned.
create or replace function public.release_distribution(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_row public.distributions%rowtype;
  v_limit integer;
  v_used integer;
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

  if v_row.household_id is not null then
    -- Match the assignment trigger's per-household lock so a release and a new
    -- assignment cannot race past the limit.
    perform pg_advisory_xact_lock(hashtextextended(v_row.household_id::text, 0));

    v_limit := public.beneficiary_aid_limit_for(v_row.household_id);
    if v_limit is not null then
      v_used := public.beneficiary_aid_used(v_row.household_id);
      if v_used > v_limit then
        raise exception
          'Aid limit reached for this household (% of %). Archive an unreleased aid record or raise the limit in Aid limits.',
          v_used, v_limit
          using errcode = 'check_violation';
      end if;
    end if;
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
