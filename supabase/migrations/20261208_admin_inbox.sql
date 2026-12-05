-- BantayAyuda · admin inbox for donor / beneficiary comments
--
-- Run once in the Supabase SQL Editor after the earlier migrations.
-- Safe to re-run.
--
-- What this adds:
--   1. When an admin replies to a comment, the donor or household receives an
--      in-dashboard notification with the reply.
--   2. Admins can start a new message to a donor or household from the
--      Messages page. The message arrives in that account's notification bell.
--   3. donation_flags joins the realtime publication so the admin bell updates
--      as soon as a new comment is submitted.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Tell the comment owner that the MSWDO replied
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notify_comment_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_role text;
  v_link text;
begin
  if new.admin_reply is null or btrim(new.admin_reply) = '' then
    return new;
  end if;

  -- Only send when the reply text actually changed.
  if old.admin_reply is not distinct from new.admin_reply then
    return new;
  end if;

  if new.kind = 'beneficiary' or new.beneficiary_id is not null then
    v_user_id := new.beneficiary_id;
    v_role := 'beneficiary';
    v_link := '/beneficiary/dashboard';
  else
    v_user_id := new.donor_id;
    v_role := 'donor';
    v_link := '/donor/dashboard';
  end if;

  perform public.push_notification(
    v_user_id,
    v_role,
    'admin_reply',
    'The MSWDO replied to your message',
    left(new.admin_reply, 240),
    v_link,
    jsonb_build_object('flag_id', new.id, 'kind', new.kind)
  );

  return new;
exception when others then
  -- Never block the reply on a notification problem.
  return new;
end;
$$;

drop trigger if exists notify_comment_reply on public.donation_flags;
create trigger notify_comment_reply
  after update of admin_reply on public.donation_flags
  for each row execute procedure public.notify_comment_reply();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Admin-initiated message to one donor or household
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_send_message(
  p_recipient uuid,
  p_body text,
  p_title text default 'Message from the MSWDO'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can send messages.' using errcode = '42501';
  end if;

  if p_recipient is null or coalesce(btrim(p_body), '') = '' then
    return;
  end if;

  select role into v_role
  from public.profiles
  where id = p_recipient;

  if v_role not in ('donor', 'beneficiary') then
    return;
  end if;

  perform public.push_notification(
    p_recipient,
    v_role,
    'admin_message',
    coalesce(nullif(btrim(p_title), ''), 'Message from the MSWDO'),
    btrim(p_body),
    case when v_role = 'donor' then '/donor/dashboard' else '/beneficiary/dashboard' end,
    jsonb_build_object('sent_by', auth.uid())
  );
end;
$$;

revoke all on function public.admin_send_message(uuid, text, text) from public;
revoke all on function public.admin_send_message(uuid, text, text) from anon;
grant execute on function public.admin_send_message(uuid, text, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Realtime: the admin bell refreshes when a comment is added or replied to
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'donation_flags'
  ) then
    alter publication supabase_realtime add table public.donation_flags;
  end if;
exception when undefined_object then
  -- Older/local projects may not have the realtime publication yet.
  null;
end $$;
