-- BantayAyuda · wipe all data while keeping the schema and admin accounts.
-- Run this in the Supabase SQL Editor (project → SQL Editor → paste → Run).
-- It keeps every row in public.profiles where role = 'admin' (and their
-- auth user), and deletes everything else.

begin;

-- 1. Transactional and content data. Schema, policies, functions stay intact.
truncate table
  public.donation_flags,
  public.notifications,
  public.batch_beneficiaries,
  public.batch_donations,
  public.batches,
  public.distributions,
  public.donations,
  public.inventory,
  public.news,
  public.privacy_requests
restart identity cascade;

-- 2. Uploaded news photos: Supabase blocks direct deletes from storage.objects.
--    Empty the `news` bucket manually instead: Dashboard → Storage → news →
--    select all files → Delete.

-- 3. Every account except admins. public.profiles and public.beneficiaries
--    cascade from auth.users, so this removes donors and households too.
delete from auth.users
where id not in (
  select id from public.profiles where role = 'admin'
);

-- 4. Safety net: orphan profile rows that have no auth user.
delete from public.profiles
where role <> 'admin'
  and id not in (select id from auth.users);

commit;
