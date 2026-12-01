-- Keep a visible trail when a household moves to another barangay or is
-- reported deceased, without hiding the record from reports.

alter table public.beneficiaries
  add column if not exists previous_barangay text,
  add column if not exists barangay_changed_at timestamptz,
  add column if not exists deceased_at timestamptz,
  add column if not exists status_note text;

comment on column public.beneficiaries.previous_barangay is
  'Barangay the household was registered in before the latest transfer.';

comment on column public.beneficiaries.barangay_changed_at is
  'When staff last changed the household barangay.';

comment on column public.beneficiaries.deceased_at is
  'When staff marked this beneficiary as deceased. The record stays visible with status = deceased.';

comment on column public.beneficiaries.status_note is
  'Optional staff note explaining a transfer or deceased status.';
