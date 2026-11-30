-- BantayAyuda · optional expiration date on inventory items
--
-- Staff set it from Inventory → stock details. The app treats an item as
-- "expiring soon" when the date is within the next 30 days, and "expired"
-- once the date has passed. Adding a nullable column keeps old rows valid.

alter table public.inventory
  add column if not exists expiration_date date;

comment on column public.inventory.expiration_date is
  'Optional expiry date of the stock currently on hand for this item.';

create index if not exists inventory_expiration_date_idx
  on public.inventory (expiration_date)
  where expiration_date is not null;
