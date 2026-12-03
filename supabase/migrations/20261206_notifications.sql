-- BantayAyuda · in-dashboard notifications
--
-- Run once in the Supabase SQL Editor, after the earlier migrations.
-- Safe to re-run.
--
-- Beneficiaries are notified when their household becomes eligible, when they
-- are included in a distribution batch, and when an item/QR is assigned to
-- them. Donors are notified when an item that came from their donation is
-- handed over to a household.
--
-- Notifications are created by database triggers, so every path that assigns
-- or releases aid produces them (registry, batch form, release console).
-- A trigger failure never blocks the real aid/donation action.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Notification table
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'beneficiary',
  type text not null,
  title text not null,
  body text,
  link text,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'notifications_role_check'
      and conrelid = 'public.notifications'::regclass
  ) then
    alter table public.notifications
      add constraint notifications_role_check
      check (role in ('beneficiary', 'donor', 'admin'));
  end if;
end $$;

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create index if not exists notifications_unread_idx
  on public.notifications (user_id)
  where read_at is null;

comment on table public.notifications is
  'In-dashboard alerts for beneficiaries and donors. Created by triggers, never by client inserts.';
comment on column public.notifications.data is
  'Small JSON payload with related ids (distribution_id, batch_id, donation_id, …).';
comment on column public.notifications.link is
  'Where the dashboard bell should take the user when the notification is tapped.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. RLS: each account reads/updates/deletes only its own notifications
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.notifications enable row level security;

drop policy if exists "read own notifications" on public.notifications;
create policy "read own notifications" on public.notifications
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "update own notifications" on public.notifications;
create policy "update own notifications" on public.notifications
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "delete own notifications" on public.notifications;
create policy "delete own notifications" on public.notifications
  for delete to authenticated
  using (auth.uid() = user_id);

grant select, update, delete on public.notifications to authenticated;
-- No insert policy: rows are only written by the SECURITY DEFINER triggers
-- below, which keeps clients from creating fake alerts.

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Shared helper
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.push_notification(
  p_user_id uuid,
  p_role text,
  p_type text,
  p_title text,
  p_body text default null,
  p_link text default null,
  p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    return;
  end if;

  insert into public.notifications (user_id, role, type, title, body, link, data)
  values (
    p_user_id,
    case when p_role in ('beneficiary', 'donor', 'admin') then p_role else 'beneficiary' end,
    p_type,
    p_title,
    p_body,
    p_link,
    coalesce(p_data, '{}'::jsonb)
  );
exception when others then
  -- Never let a notification problem block aid assignment or release.
  null;
end;
$$;

revoke all on function public.push_notification(uuid, text, text, text, text, text, jsonb) from public;
revoke all on function public.push_notification(uuid, text, text, text, text, text, jsonb) from anon;
revoke all on function public.push_notification(uuid, text, text, text, text, text, jsonb) from authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Beneficiary: household verified → eligible for aid
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_household_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.verification_status = 'verified'
     and coalesce(old.verification_status, 'unverified') <> 'verified' then
    perform public.push_notification(
      new.id,
      'beneficiary',
      'household_verified',
      'Your household is verified',
      'You are now eligible to receive aid. Assigned items and QR codes will appear in My aid & QR.',
      '/beneficiary/dashboard?tab=claim',
      jsonb_build_object('household_id', new.id)
    );
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists notify_household_verified on public.beneficiaries;
create trigger notify_household_verified
  after update of verification_status on public.beneficiaries
  for each row execute procedure public.notify_household_verified();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Beneficiary: item + QR assigned (single aid or batch item)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_aid_assigned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_name text;
  v_unit text;
  v_qty text;
begin
  if new.household_id is null or new.archived_at is not null then
    return new;
  end if;

  if new.batch_id is not null then
    select name into v_batch_name from public.batches where id = new.batch_id;
  end if;

  v_unit := case when new.unit is null or new.unit = '' then '' else ' ' || new.unit end;
  v_qty := coalesce(new.quantity::text, '');

  perform public.push_notification(
    new.household_id,
    'beneficiary',
    'aid_assigned',
    'Aid assigned to your household',
    format(
      '%s %s%s is ready for your household%s. Show the QR in My aid & QR when collecting.',
      coalesce(new.item, 'Relief item'),
      v_qty,
      v_unit,
      case when v_batch_name is null then '' else ' as part of ' || v_batch_name end
    ),
    '/beneficiary/dashboard?tab=claim',
    jsonb_build_object(
      'distribution_id', new.id,
      'batch_id', new.batch_id,
      'donation_id', new.donation_id,
      'serial_number', new.serial_number,
      'item', new.item
    )
  );

  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists notify_aid_assigned on public.distributions;
create trigger notify_aid_assigned
  after insert on public.distributions
  for each row execute procedure public.notify_aid_assigned();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Beneficiary: included in a batch (covers reused/existing QRs)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_batch_household()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch public.batches%rowtype;
  v_date text;
begin
  select * into v_batch from public.batches where id = new.batch_id;
  if not found then
    return new;
  end if;

  -- A new aid record already produced an "aid assigned" notification for this
  -- batch, so only send the batch alert when the QR was reused.
  if exists (
    select 1 from public.notifications n
    where n.user_id = new.household_id
      and n.type = 'aid_assigned'
      and (n.data->>'batch_id') = new.batch_id::text
  ) then
    return new;
  end if;

  v_date := case
    when v_batch.distribution_date is null then ''
    else ' on ' || to_char(v_batch.distribution_date, 'Mon DD, YYYY')
  end;

  perform public.push_notification(
    new.household_id,
    'beneficiary',
    'batch_assigned',
    'You are included in a distribution batch',
    format(
      'Your household is included in %s%s. Bring your QR or wait for the MSWDO announcement.',
      coalesce(v_batch.name, 'a distribution batch'),
      v_date
    ),
    '/beneficiary/dashboard?tab=claim',
    jsonb_build_object(
      'batch_id', v_batch.id,
      'distribution_id', new.distribution_id,
      'distribution_date', v_batch.distribution_date
    )
  );

  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists notify_batch_household on public.batch_beneficiaries;
create trigger notify_batch_household
  after insert on public.batch_beneficiaries
  for each row execute procedure public.notify_batch_household();

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Donor: donation item was handed over to a household
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_donor_distribution()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_donor_id uuid;
  v_unit text;
  v_qty text;
  v_place text;
begin
  -- Fire only when aid is released (null → timestamp), not on ordinary edits.
  if new.released_at is null or old.released_at is not null then
    return new;
  end if;

  if new.donation_id is null then
    return new;
  end if;

  select donor_id into v_donor_id from public.donations where id = new.donation_id;
  if v_donor_id is null then
    return new;
  end if;

  v_unit := case when new.unit is null or new.unit = '' then '' else ' ' || new.unit end;
  v_qty := coalesce(new.quantity::text, '');
  v_place := case
    when new.barangay is null or new.barangay = '' then ''
    else ' in Brgy. ' || new.barangay
  end;

  perform public.push_notification(
    v_donor_id,
    'donor',
    'donation_distributed',
    'Your donation was distributed',
    format(
      '%s %s%s from your donation was handed over to a household%s.',
      coalesce(new.item, 'An item'),
      v_qty,
      v_unit,
      v_place
    ),
    '/donor/dashboard',
    jsonb_build_object(
      'donation_id', new.donation_id,
      'distribution_id', new.id,
      'batch_id', new.batch_id,
      'item', new.item,
      'quantity', new.quantity,
      'unit', new.unit,
      'barangay', new.barangay
    )
  );

  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists notify_donor_distribution on public.distributions;
create trigger notify_donor_distribution
  after update of released_at on public.distributions
  for each row execute procedure public.notify_donor_distribution();

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Realtime: let open dashboards receive new alerts immediately
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
exception when undefined_object then
  -- Older/local projects may not have the realtime publication yet.
  null;
end $$;
