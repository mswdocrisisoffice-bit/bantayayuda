-- BantayAyuda · beneficiary account activity in the admin registry
--
-- Run once in the Supabase SQL Editor. Safe to re-run.
--
-- Beneficiary accounts use auth.users, which the browser client cannot read
-- directly. This admin-only security-definer function returns only the sign-in
-- timestamp for beneficiary accounts — no email, phone, or other private data.

drop function if exists public.beneficiary_account_activity();

create function public.beneficiary_account_activity()
returns table (
  id uuid,
  last_sign_in_at timestamptz,
  signed_up_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    p.id,
    u.last_sign_in_at,
    u.created_at as signed_up_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.role = 'beneficiary'
    and public.is_admin()
$$;

-- Only signed-in users can call it, and the function itself rejects non-admins.
-- anon and PUBLIC must never reach it.
revoke all on function public.beneficiary_account_activity() from public;
revoke all on function public.beneficiary_account_activity() from anon;
grant execute on function public.beneficiary_account_activity() to authenticated;
