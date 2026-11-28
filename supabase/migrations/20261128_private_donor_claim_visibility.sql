-- BantayAyuda · admin-enabled private donors in the claim donor list
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- A private donation is normally hidden from the public feed AND from the
-- beneficiary claim form. Sometimes staff record a private donation on behalf
-- of a barangay (for example Barangay Alae) and still need beneficiaries to be
-- able to pick that donor as the source of their claim. This migration adds an
-- admin-only switch for that case and exposes ONLY a masked label through an
-- RPC: the first letter of the donor's name plus a period. The full name is
-- never returned to beneficiaries.

alter table public.donations
  add column if not exists claim_list_visible boolean not null default false;

comment on column public.donations.claim_list_visible is
  'Admin-only: allow a private donation to appear in the beneficiary claim donor picker with only the first letter of the donor name.';

-- Supabase grants these by default, but make it explicit for older projects.
-- Row Level Security still decides which rows each role may see.
grant select, insert, update on public.donations to authenticated;

drop function if exists public.claim_donor_options();

create function public.claim_donor_options()
returns table (
  id uuid,
  donor_label text,
  is_private boolean,
  item text,
  quantity text,
  unit text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    d.id,
    case
      when coalesce(d.is_private, false) then
        case
          when nullif(btrim(coalesce(d.donor_name, '')), '') is null then 'Private donor'
          else upper(left(btrim(d.donor_name), 1)) || '.'
        end
      else nullif(btrim(coalesce(d.donor_name, '')), '')
    end as donor_label,
    coalesce(d.is_private, false) as is_private,
    d.item,
    d.quantity::text,
    d.unit,
    d.created_at
  from public.donations d
  where coalesce(d.status, 'confirmed') = 'confirmed'
    and d.archived_at is null
    and (
      not coalesce(d.is_private, false)
      or coalesce(d.claim_list_visible, false)
    )
  order by d.created_at desc;
$$;

-- The function is only for signed-in beneficiaries/staff. anon and PUBLIC must
-- not be able to call it, and no full private donor name is returned.
revoke all on function public.claim_donor_options() from public;
revoke all on function public.claim_donor_options() from anon;
grant execute on function public.claim_donor_options() to authenticated;
