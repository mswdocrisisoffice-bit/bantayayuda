-- BantayAyuda · Only verified households may receive aid
--
-- Run once in the Supabase SQL Editor, after the earlier migrations. Safe to re-run.
--
-- The registry and the batch form already hide unverified households, and the
-- distributions insert policy checks verification. These guards close the two
-- remaining gaps:
--   1. A QR assigned while the household was verified could still be released
--      after the verification was removed.
--   2. batch_beneficiaries rows could be written directly through the API for
--      a household that is not verified.
--
-- "Pending" in the admin screens means verification_status <> 'verified'.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Aid rows and batch membership require a verified household
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.require_verified_household()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  -- On updates only the household link matters; releasing or archiving an
  -- existing aid record must still work.
  if tg_op = 'UPDATE' then
    if new.household_id is not distinct from old.household_id then
      return new;
    end if;
  end if;

  -- Legacy aid rows may have no household link. Leave those alone.
  if new.household_id is null then
    return new;
  end if;

  -- RLS already limits these writes to MSWDO staff. Let other roles get the
  -- normal permission error instead of exposing a household's verification.
  if not public.is_admin() then
    return new;
  end if;

  select coalesce(b.verification_status, 'unverified')
    into v_status
    from public.beneficiaries b
   where b.id = new.household_id;

  if v_status is null then
    raise exception 'Household not found.';
  end if;

  if v_status <> 'verified' then
    raise exception 'This household is not verified yet. Verify it in Individual aid first.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists require_verified_household on public.distributions;
create trigger require_verified_household
  before insert or update on public.distributions
  for each row execute procedure public.require_verified_household();

drop trigger if exists require_verified_household on public.batch_beneficiaries;
create trigger require_verified_household
  before insert or update on public.batch_beneficiaries
  for each row execute procedure public.require_verified_household();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. QR release re-checks verification
-- ─────────────────────────────────────────────────────────────────────────────
-- Same body as 20261204_beneficiary_aid_limits.sql, with one extra check: the
-- household must still be verified at the moment the aid is handed over.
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
    if not exists (
      select 1
        from public.beneficiaries b
       where b.id = v_row.household_id
         and coalesce(b.verification_status, 'unverified') = 'verified'
    ) then
      raise exception 'This household is not verified, so the aid cannot be released. Verify it in Individual aid first.'
        using errcode = 'check_violation';
    end if;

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

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Adding a household to a batch pulls in its unreleased QR
-- ─────────────────────────────────────────────────────────────────────────────
-- The batch form already reuses existing QRs, but a stale list or a direct API
-- call could still hit "This household still has unreleased aid". Move that aid
-- into the batch in the same transaction instead. A household that belongs to
-- another Pending/Ongoing batch is still refused.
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

  update public.distributions d
     set batch_id = new.batch_id
   where d.household_id = new.household_id
     and coalesce(d.status, 'confirmed') = 'confirmed'
     and d.released_at is null
     and d.archived_at is null
     and (d.batch_id is null or d.batch_id <> new.batch_id);

  return new;
end;
$$;

drop trigger if exists prevent_active_batch_household_duplicate on public.batch_beneficiaries;
create trigger prevent_active_batch_household_duplicate
  before insert on public.batch_beneficiaries
  for each row execute procedure public.prevent_active_batch_household_duplicate();
