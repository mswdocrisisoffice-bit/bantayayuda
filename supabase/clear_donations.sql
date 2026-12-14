-- BantayAyuda · remove ALL donations (keep everything else).
-- Run in the Supabase SQL Editor.

begin;

-- distributions.donation_id has no cascade, so unlink aid records first
-- (the distribution rows themselves are kept).
update public.distributions
set donation_id = null
where donation_id is not null;

-- batch_donations also references donations without cascade.
delete from public.batch_donations;

-- donation_flags cascade automatically. This deletes every donation:
-- pending, confirmed, and archived.
delete from public.donations;

commit;
