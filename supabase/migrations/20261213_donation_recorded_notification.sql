-- BantayAyuda · notify a donor when their donation is recorded
--
-- Run once in the Supabase SQL Editor, after 20261206_notifications.sql.
-- Safe to re-run.
--
-- Why: the notifications migration only alerts a donor when an item from their
-- donation is handed over to a household (distributions.released_at). Recording
-- the donation itself produced no alert, so a blood donation appeared in the
-- donor dashboard history with an empty bell.
--
-- Privacy (RA 10173): the message is deliberately generic. Blood/health items
-- are sensitive personal information, so the notification never names the item
-- or any health detail. Only the donation id is stored in data.

create or replace function public.notify_donor_donation_recorded()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Guest donations have no donor account to notify.
  if new.donor_id is null then
    return new;
  end if;

  -- Archived/removed records are not "new" donations.
  if coalesce(new.status, 'pending') = 'archived' then
    return new;
  end if;

  -- On update, only notify when the donation is newly linked to a donor.
  -- (UPDATE OF donor_id also fires when the column is set to the same value.)
  if tg_op = 'UPDATE' and old.donor_id is not distinct from new.donor_id then
    return new;
  end if;

  perform public.push_notification(
    new.donor_id,
    'donor',
    'donation_recorded',
    'Thank you for your donation',
    'Your donation was recorded on your donor account. Open your dashboard to see it in your history.',
    '/donor/dashboard',
    jsonb_build_object('donation_id', new.id)
  );

  return new;
exception when others then
  -- A notification problem must never block saving the donation.
  return new;
end;
$$;

drop trigger if exists notify_donor_donation_recorded on public.donations;
create trigger notify_donor_donation_recorded
  after insert or update of donor_id on public.donations
  for each row execute procedure public.notify_donor_donation_recorded();

-- Realtime for notifications is already enabled by 20261206_notifications.sql.
