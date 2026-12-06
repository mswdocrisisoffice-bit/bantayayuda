-- BantayAyuda · several photos per news post
--
-- Run once in the Supabase SQL Editor, after 20261211_news.sql.
-- Safe to re-run.
--
-- The donor carousel advances through every photo automatically. image_url is
-- kept as the first photo so older code and rows keep working.

alter table public.news
  add column if not exists image_urls text[];

-- Carry over photos posted before this migration.
update public.news
set image_urls = array[image_url]
where image_url is not null
  and (image_urls is null or cardinality(image_urls) = 0);

comment on column public.news.image_urls is 'All photos for this post, in display order.';
