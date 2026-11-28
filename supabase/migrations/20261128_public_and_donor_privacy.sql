-- BantayAyuda · Public donor privacy and donor recipient privacy
--
-- Run in the Supabase SQL Editor (in filename order). Safe to re-run.
-- Choose **Run and enable RLS** if the SQL Editor shows the RLS dialog.
--
-- Public screens receive only the FIRST LETTER of a donor name, and donor
-- dashboards receive only the FIRST NAME of the household that received aid.
-- Masking happens here, before data leaves Supabase — not just in the browser.

-- ── Shared formatting helpers ───────────────────────────────────────────────
create or replace function public.donor_initial(p_name text)
returns text
language sql
immutable
as $$
  select case
    when nullif(btrim(coalesce(p_name, '')), '') is null then 'Anonymous'
    when lower(btrim(p_name)) = 'anonymous' then 'Anonymous'
    else upper(left(btrim(p_name), 1)) || '.'
  end;
$$;

create or replace function public.first_name_only(p_name text)
returns text
language sql
immutable
as $$
  select case
    when nullif(btrim(coalesce(p_name, '')), '') is null then ''
    -- Household heads may be stored as "Last, First Middle".
    when position(',' in btrim(p_name)) > 0 then
      nullif(
        split_part(btrim(substring(btrim(p_name) from position(',' in btrim(p_name)) + 1)), ' ', 1),
        ''
      )
    else nullif(split_part(btrim(p_name), ' ', 1), '')
  end;
$$;

-- ── Close the raw public table read ────────────────────────────────────────
-- The old policy let anyone with the anon key select donor_name directly from
-- public.donations. Public screens now use the masked RPCs below, so the raw
-- table policy is removed. Donors still read their own rows; admins read all.
drop policy if exists "public reads confirmed public donations" on public.donations;

-- ── Public donation feed ────────────────────────────────────────────────────
-- Returns only display-safe fields. donor_name is already masked, so the
-- landing page never receives the real name (not even in the network payload).
drop function if exists public.public_donation_feed(integer);
create function public.public_donation_feed(p_limit integer default 8)
returns setof jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', d.id,
    'donor_name', public.donor_initial(d.donor_name),
    'item', d.item,
    'quantity', d.quantity,
    'unit', to_jsonb(d) ->> 'unit',
    'category', to_jsonb(d) ->> 'category',
    'barangay', d.barangay,
    'created_at', d.created_at
  )
  from public.donations d
  where coalesce(d.status, '') = 'confirmed'
    and coalesce(d.is_private, false) = false
    and d.archived_at is null
  order by d.created_at desc nulls last
  limit least(greatest(coalesce(p_limit, 8), 1), 50);
$$;

revoke execute on function public.public_donation_feed(integer) from public;
grant execute on function public.public_donation_feed(integer) to anon, authenticated;

-- ── Public/barangay map donations ───────────────────────────────────────────
-- donor_key is a one-way key used only for the "unique donors" count. It is
-- hashed so no real name or profile id is exposed to public/donor viewers.
drop function if exists public.public_donations_map();
create function public.public_donations_map()
returns setof jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'barangay', d.barangay,
    'donor_name', public.donor_initial(d.donor_name),
    'donor_key', case
      when d.donor_id is not null then md5('id:' || d.donor_id::text)
      when nullif(btrim(coalesce(d.donor_name, '')), '') is null then null
      else md5('name:' || lower(btrim(d.donor_name)))
    end,
    'item', d.item,
    'quantity', d.quantity,
    'unit', to_jsonb(d) ->> 'unit',
    'status', d.status,
    'created_at', d.created_at
  )
  from public.donations d
  where coalesce(d.status, '') <> 'archived'
    and (
      coalesce(d.is_private, false) = false
      or d.donor_id = auth.uid()
    )
  order by d.created_at desc nulls last;
$$;

revoke execute on function public.public_donations_map() from public;
grant execute on function public.public_donations_map() to anon, authenticated;

-- ── Donor → recipient view ──────────────────────────────────────────────────
-- Replaces the old RPC with one that enforces the donor's own scope and masks
-- the household head down to a first name. Pending/rejected claims are hidden.
drop function if exists public.donor_donation_distribution();
create function public.donor_donation_distribution()
returns setof jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  return query
  select jsonb_build_object(
    'id', dst.id,
    'donation_id', dst.donation_id,
    'household_id', dst.household_id,
    'recipient_name', public.first_name_only(
      coalesce(
        nullif(btrim(coalesce(dst.household_head, '')), ''),
        nullif(btrim(coalesce(b.household_head, '')), ''),
        'Household'
      )
    ),
    'barangay', coalesce(nullif(to_jsonb(dst) ->> 'barangay', ''), dn.barangay),
    'distributed_at', dst.created_at,
    'qty', dst.quantity,
    'status', dst.status,
    'donation', jsonb_build_object(
      'id', dn.id,
      'item', dn.item,
      'quantity', dn.quantity,
      'unit', to_jsonb(dn) ->> 'unit',
      'category', to_jsonb(dn) ->> 'category',
      'barangay', dn.barangay,
      'status', dn.status,
      'created_at', dn.created_at
    )
  )
  from public.distributions dst
  join public.donations dn on dn.id = dst.donation_id
  left join public.beneficiaries b on b.id = dst.household_id
  where dn.donor_id = auth.uid()
    and dst.archived_at is null
    and dn.archived_at is null
    and lower(coalesce(dst.status, 'pending')) in ('confirmed', 'completed', 'approved', 'distributed')
  order by dst.created_at desc nulls last;
end;
$$;

revoke execute on function public.donor_donation_distribution() from public;
grant execute on function public.donor_donation_distribution() to authenticated;
