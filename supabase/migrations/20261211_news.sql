-- BantayAyuda · community news for the donor dashboard
--
-- Run once in the Supabase SQL Editor, after the earlier migrations.
-- Safe to re-run.
--
-- Admins post short updates with a photo; the donor dashboard shows them as an
-- auto-advancing carousel. Photos live in the public `news` storage bucket.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. News table
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  image_url text,
  published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists news_created_at_idx on public.news (created_at desc);

comment on table public.news is 'Short updates and photos shown to donors.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Row Level Security
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.news enable row level security;

drop policy if exists "public reads published news" on public.news;
create policy "public reads published news"
  on public.news for select
  using (published or public.is_admin());

drop policy if exists "admin inserts news" on public.news;
create policy "admin inserts news"
  on public.news for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "admin updates news" on public.news;
create policy "admin updates news"
  on public.news for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "admin deletes news" on public.news;
create policy "admin deletes news"
  on public.news for delete
  to authenticated
  using (public.is_admin());

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Storage for news photos (public read, admin write)
-- ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('news', 'news', true)
on conflict (id) do nothing;

drop policy if exists "news images are public" on storage.objects;
create policy "news images are public"
  on storage.objects for select
  using (bucket_id = 'news');

drop policy if exists "admins upload news images" on storage.objects;
create policy "admins upload news images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'news' and public.is_admin());

drop policy if exists "admins update news images" on storage.objects;
create policy "admins update news images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'news' and public.is_admin());

drop policy if exists "admins delete news images" on storage.objects;
create policy "admins delete news images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'news' and public.is_admin());
