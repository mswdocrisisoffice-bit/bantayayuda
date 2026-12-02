# BantayAyuda

Relief goods and distribution tracking web app for Manolo Fortich's 22 barangays.

**Stack:** React (Vite) + Tailwind CSS · Supabase (Auth, Postgres, Storage) · Vercel

## 1. Open in VS Code

```bash
cd bantayayuda
npm install
```

## 2. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com) (Singapore region recommended).
2. Open **SQL Editor** in your Supabase dashboard, paste the contents of
   `supabase/schema.sql`, and run it. This creates the tables, RLS policies,
   and public dashboard functions. No signature storage bucket is needed.
3. Also run every file in `supabase/migrations/` in the SQL Editor, in
   filename order. They add the archive/restore functions, archived-record
   cleanup, donation/beneficiary archive columns, public dashboard totals,
   beneficiary comments, and — in `20261128_beneficiary_claims.sql` — the
   `serial_number` claim code, beneficiary claim RLS, and staff review access.
   `20261128_no_claim_stock_deduction.sql` removes old triggers that reduced
   inventory when a donation or claim was recorded; stock now changes only for
   confirmed whole-number donations and their corrections, never for claims.
   It also backs up and repairs inventory from valid confirmed donations.
   `20261128_private_donor_claim_visibility.sql` lets an admin show a private
   donation in the beneficiary donor picker using only the first letter of the
   donor's name.
   `20261128_beneficiary_last_seen.sql` adds an admin-only function so the
   beneficiary registry can show each account's last login and how many days,
   weeks, or months it has been inactive. No email or phone number is exposed.
   `20261128_portal_role_separation.sql` keeps the portals separate: a donor
   (or admin) account can no longer log in to the beneficiary portal or create
   a household row, and claims/messages require the matching account role.
   `20261128_admin_registration.sql` adds the Admin login → Register form for
   MSWDO staff, guarded by one reusable MSWDO code (seeded in the migration).
   There is no code generator and no code manager UI — only that single code
   works. The database validates it, so signup metadata alone cannot grant
   admin access. Never display the code in the app.
   `20261128_public_and_donor_privacy.sql` masks names inside the database:
    the public feed/map return only the first letter of a donor's name, and the
    donor dashboard RPC returns only the first name of the household head who
    received a donation. The old public raw-table read is removed, so the anon
    key cannot fetch full donor names directly. Staff maps/reports keep full
    names for official use.
    `20261130_inventory_expiration_date.sql` adds an expiration date to each
    inventory item; `20261201_verified_assigned_aid.sql` replaces
    beneficiary-submitted claims with verified households, staff-assigned aid,
    and QR-scan release. It drops the old beneficiary insert policy, adds
    `verify_household()` and `release_distribution()`, and records who assigned
    and released each aid record.
    `20261202_batch_management.sql` adds admin-only Batch Management tables
    (`batches`, `batch_donations`, `batch_beneficiaries`), links aid records with
    `distributions.batch_id`, and prevents the same donation or household from
    being planned in two active batches.
    `20261204_beneficiary_aid_limits.sql` adds the admin-configurable household
    aid limit (`aid_limit_settings`), an optional per-household
    `beneficiaries.aid_limit_override`, and database guards that block extra
    assignments and QR releases once a household reaches its limit. Limits can
    count aid over a lifetime, per year, or per month.
    If the SQL Editor shows an RLS dialog, choose **Run and enable RLS** rather
    than Run without RLS.
4. Go to **Project Settings → API** and copy your **Project URL** and
   **anon public key**.
5. Copy `.env.example` to `.env` and fill in those two values:

```bash
cp .env.example .env
```

## 3. Run locally

```bash
npm run dev
```

Opens at `http://localhost:5173`.

## 4. Deploy to Vercel

1. Push this project to a GitHub repo.
2. In Vercel, **Import Project** from that repo (framework preset: Vite).
3. Add the same two environment variables (`VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`) under **Project Settings → Environment Variables**.
4. Deploy.

## Project structure

```
src/
├── pages/
│   ├── LandingPage.jsx          # role selection + public donation feed
│   ├── donor/                   # login, dashboard, distribution status
│   ├── admin/                   # login, dashboard, donations/registry/release tabs
│   │   ├── VerifyAssignModal.jsx # verify household → assign item + donation → QR
│   │   ├── AidLimitsTab.jsx      # global and per-household aid limits
│   │   └── DistributionRecordTab.jsx # released aid record + per-item totals, CSV/print
│   └── beneficiary/             # register, aid/QR panel, dashboard, aid history
├── components/
│   ├── ui/                      # Button, Card, Badge, PasswordInput
│   ├── ClaimQr.jsx              # QR + code shown in the beneficiary dashboard
│   └── QrScanField.jsx          # camera/manual QR-code lookup for staff
├── lib/
│   ├── aidLimits.js             # limit settings, periods, usage helpers
│   ├── aidStatus.js             # shared Ready to claim / Released labels
│   ├── claimQr.js               # claim code + QR payload helpers
│   └── supabase.js              # Supabase client
└── App.jsx                      # routes
supabase/schema.sql              # full DB schema + RLS policies
```

## Notes

- Colors, roles, and layout follow the approved prototype (Donor = green,
  Administrator = red, Beneficiary = blue), defined in `tailwind.config.js`.
- Donations are logged by donors but only become `confirmed` once an admin
  records them (`DonationsTab.jsx`) — matches the capstone's duplicate-aid
  prevention design, where the backend registry is the source of truth.
- Beneficiaries self-register from the beneficiary login page and only maintain
  their household details. They do not pick items or file claims.
- The household fill-up form is always reachable in the beneficiary dashboard
  under **Profile → Household details for the registry**. It also appears on
  Overview and My aid & QR whenever the registry row is missing or incomplete.
  It saves the head's full name, barangay, home address, contact number, 4Ps
  status, and family members (name, relation, age, sex); the member count becomes
  the registry's household size. Saving updates the existing row created at
  signup, so admin sees the latest details for verification.
- Staff check the household in **Batch Management → Individual aid → Verify &
  assign aid** for a single household or walk-in, choose the item, quantity, and
  donation source, and the QR appears in the household's **My aid & QR** tab
  right away. No e-signature step.
- **Batch Management** (admin only) lives in the blue Admin sidebar: **Batch
  distribution** plans group events and, when clicked, reveals the hidden
  **Individual aid** item for one household. Batch distribution is the only
  place to assign aid to multiple
  households. It plans a distribution event with confirmed donations, a date and
  a barangay, then lists the registered beneficiary accounts in that barangay
  (with their barangay shown) and creates one QR per household per item.
  Unverified accounts can be selected and are verified automatically; an
  existing unreleased QR for the same item is reused instead of duplicated, and
  only accounts in another active batch are disabled.
  Staff scan them in Release aid and move the batch through Pending → Ongoing
  → Completed. Active batches reject a donation or household that is already
  planned elsewhere, and quantities are checked against both the donation
  record and Inventory on hand. For each donation staff can enter either
  **Qty / household** or **Split total**: typing a whole amount such as 5000
  for 5 selected households assigns 1000 to each. The share is recalculated
  whenever the household selection changes, and any odd remainder is shown.
- **Aid limits** (admin sidebar → Release aid → Aid limits) sets a default maximum number of
  aid records per household and can optionally override it for one household.
  Choose a lifetime, yearly, or monthly period. An assigned QR already uses one
  slot; released aid stays counted inside the selected period, and archived
  records free their slot again. The database rejects a new assignment or QR
  release that would exceed the limit, and the registry and batch form disable
  or warn about households that have reached it.
- **Reports** is also a branch in the blue Admin sidebar: clicking it reveals
  the hidden **Report generator** and **Requisition (RIS)** items underneath.
  Direct links to either child auto-open the Reports branch. The Reports →
  Beneficiaries tab lists **all registered households**, including those with
  no aid assigned yet (marked "No aid yet"); older walk-in aid records without
  a registry row are still shown. Claimed and unclaimed aid are shown together:
  a record is **Claimed** when `released_at` is set (QR scanned in Release aid)
  and **Unclaimed** when it is assigned but not yet released. The summary cards
  and each household card show both counts, and the distribution CSV includes
  Claim status and Released at columns.
- The beneficiary dashboard refreshes via Supabase realtime when aid is assigned
  or released.
- Assigned aid is saved as `confirmed` (so donor reports keep working) with
  `assigned_by` set. Staff then **Release aid**: scan or type the code and tap
  Give this aid & confirm release, which sets `released_at`/`released_by`.
  If the wrong household or item was assigned, use **Decline / cancel this aid**
  instead: the QR moves to Archive, disappears from the beneficiary dashboard,
  and frees its aid-limit slot. A QR can only be released once. The code is the
  record's `serial_number`; the QR encodes `BANTAYAYUDA-CLAIM:<code>`.
- **Distribution record** (admin sidebar → Operations, or the link on Release
  aid) lists every QR that was actually handed over: item, quantity, household,
  barangay, batch, release date/time, releasing staff, and code. Its
  **What was distributed** panel totals the quantity per item and unit, and the
  filtered record can be exported to CSV or printed. Assigned aid that has not
  been released is not included.
- A private donation can be enabled by an admin from **Reports → Donor registry
  tab → Private donor list**. The donor list and private donor list sit side by
  side. Enabled donors appear in the staff aid-assignment list with only the
  first letter of the name; the full name stays in the admin donation record.
- Donations recorded offline are queued on the device and sync when online.
  Verification, assignment, and QR release require an internet connection.
- Gift stock changes only when a confirmed donation is recorded, corrected, or
  archived. Assigning and releasing aid never adds or subtracts inventory.
- The barangay aid map (`AdminDashboard.jsx`) is a placeholder — plug in your
  SVG/GeoJSON map of the 22 barangays where indicated.
- Admin accounts should be created directly in Supabase (Auth → Users) with
  `role: admin` set in `profiles`, not through public self-registration.
