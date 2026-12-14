-- BantayAyuda · record the date a donation was actually given
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Donations only had created_at (when staff typed the record). Staff can now
-- enter the real date the donation was given, which may be earlier.

alter table public.donations
  add column if not exists donation_date date;

comment on column public.donations.donation_date is
  'Date the donation was actually given. Falls back to created_at when empty.';

-- Existing rows: use the record date, in Philippine time.
update public.donations
   set donation_date = (created_at at time zone 'Asia/Manila')::date
 where donation_date is null
   and created_at is not null;

create index if not exists donations_donation_date_idx
  on public.donations (donation_date);
