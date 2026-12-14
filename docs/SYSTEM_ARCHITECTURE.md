# BantayAyuda - System Architecture Guide

> Hand this document to an AI assistant (Claude) before asking it to change the
> system. It describes what the system is, how it is built, and the rules that
> must not be broken.

## 1. What the system is

BantayAyuda is a relief-goods and aid-distribution tracking PWA for the MSWDO of
Manolo Fortich, Bukidnon, Philippines (22 barangays). It tracks donations,
inventory, household aid, batches, reports, and news.

There are four experiences:

| Experience | Who uses it | Entry point |
| --- | --- | --- |
| Public landing | Anyone | `/` |
| Donor portal | People who donate | `/donor/login` |
| Beneficiary portal | Households receiving aid | `/beneficiary/login` |
| Admin workspace | MSWDO staff / admins | `/admin/login` |

## 2. Tech stack

**Frontend**
- React 18 + Vite 5, JavaScript/JSX (no TypeScript)
- React Router 6 (`BrowserRouter`, `basename={import.meta.env.BASE_URL}`)
- Tailwind CSS 3.4, custom theme in `tailwind.config.js` + CSS variables in `src/index.css`
- Leaflet / react-leaflet for the barangay map (`src/components/ui/BarangayMap.jsx`)
- `qrcode.react` for aid/claim QR codes
- `vite-plugin-pwa` (service worker, offline cache, installable app)

**Backend**
- Supabase: PostgreSQL, Auth (email/password), Storage, Row Level Security (RLS)
- There is **no custom server**. The browser talks directly to Supabase with the
  public anon key (`src/lib/supabase.js`). Security depends entirely on RLS.

**Deployment**
- `npm run build` → `dist/`
- Vercel (root base path, `vercel.json` SPA rewrites)
- Legacy GitHub Pages branch (`gh-pages`, via `npm run deploy`) - kept for
  reference; `vercel.json` + `public/404.html` handle deep links on static hosts
- Installable PWA; the service worker may serve an old build until a hard refresh

## 3. High-level flow

```mermaid
flowchart LR
  subgraph Users
    Public[Public visitor]
    Donor[Donor]
    HH[Household / beneficiary]
    Staff[MSWDO admin]
  end

  subgraph Client["Browser PWA (React + Vite)"]
    UI[Pages & components]
    Guard[PortalGuard + portalRole.js]
    Theme[PortalThemeScope / ThemeToggle]
    Queue[offlineQueue.js]
    SW[Service worker cache]
  end

  subgraph Supabase
    Auth[Auth - email / password]
    DB[(PostgreSQL + RLS)]
    Storage[(Storage - avatars, news)]
  end

  Public --> UI
  Donor --> Guard
  HH --> Guard
  Staff --> Guard
  Guard --> Auth
  UI --> DB
  UI --> Storage
  UI --- Theme
  UI --- Queue
  UI --- SW
```

## 4. Routes (`src/App.jsx`)

| Route | Page | Guard |
| --- | --- | --- |
| `/` | `LandingPage.jsx` | none |
| `/privacy` | `PrivacyNotice.jsx` | none (public RA 10173 notice) |
| `/reset-password` | `auth/ResetPassword.jsx` | none (email recovery link target) |
| `/donor/login` | `donor/DonorLogin.jsx` | none |
| `/donor/dashboard` | `donor/DonorDashboard.jsx` | `PortalGuard role="donor"` + `PortalThemeScope` |
| `/donor/status` | `donor/DistributionStatus.jsx` | none |
| `/admin/login` | `admin/AdminLogin.jsx` | none |
| `/admin/*` | see below | `PortalGuard role="admin"` + `AdminLayout` |
| `/beneficiary/login` | `beneficiary/BeneficiaryLogin.jsx` | none |
| `/beneficiary/register` | `beneficiary/BeneficiaryRegister.jsx` | none |
| `/beneficiary/dashboard` | `beneficiary/BeneficiaryDashboard.jsx` | `PortalGuard role="beneficiary"` + `PortalThemeScope` |
| `/beneficiary/history` | `beneficiary/AidHistory.jsx` | same layout route |

Admin routes inside `AdminLayout`:

- `/admin/dashboard` - `AdminDashboard`
- `/admin/messages` - `AdminMessages`
- Aid group (tabbed via `AdminGroupTabs group="aid"`):
  - `/admin/batches` - `BatchManagementTab`
  - `/admin/batches/individual` - `BeneficiaryRegistryTab`
  - `/admin/distribution` - `ReviewDistributionsTab`
  - `/admin/distribution-record` - `DistributionRecordTab`
  - `/admin/aid-limits` - `AidLimitsTab`
- `/admin/donations` - `DonationsTab`
- `/admin/inventory` - `InventoryTab`
- `/admin/reports` - `ReportsTab`
- `/admin/report-generator` - `ReportGenerator`
- `/admin/ris` - `RisTab`
- `/admin/archive` - `ArchiveTab`
- `/admin/news` - `NewsTab`
- `/admin/staff-profile` - `StaffProfileTab`
- `/admin/manual` - `AdminManual`

## 5. Identity, roles, and access

- Every account is an `auth.users` row. A trigger (`handle_new_user`) creates the
  matching `public.profiles` row using signup metadata (`full_name`, `username`,
  `role`).
- `profiles.role` is one of `donor`, `admin`, `beneficiary` and is the source of
  truth for which portal an account belongs to.
- `PortalGuard` + `checkPortalRole()` (`src/lib/portalRole.js`) keep the UI
  portals separate and cache the role in localStorage for offline use.
  **RLS is the real security boundary.**
- `public.is_admin()` is a `security definer` helper used by almost every admin
  policy.
- Archived accounts (`profiles.archived_at is not null`) cannot sign in; an
  existing session is signed out by `PortalGuard`.

## 6. Data model

### Core tables

| Table | Purpose | Key points |
| --- | --- | --- |
| `profiles` | One row per account | `id` → `auth.users.id` (cascade); `role`; `archived_at` for donor archive; `privacy_consent_at` / `privacy_consent_version` for RA 10173 consent |
| `beneficiaries` | Household registry | `id` → `auth.users.id`; household head, barangay, size, verification status, `status` (`active`/`archived`), `archived_at`, transfer/deceased fields |
| `donations` | Items received from donors | `donor_id` → `profiles` (`on delete set null`), `donor_name`, item, quantity, category, barangay, `status` (`pending`/`confirmed`/`archived`), `archived_at`, `expiration_date` |
| `distributions` | Aid given to a household | `household_id` → `beneficiaries`, `donation_id` → `donations`, serial number / QR, status, `released_at`, `archived_at` |
| `donation_flags` | Donor / beneficiary comments | `donation_id`, `donor_id`, `beneficiary_id`, `kind`, message, admin reply, `status` |
| `inventory` | Stock on hand per item | `category`, `item`, `unit`, `quantity_on_hand`, `expiration_date` (managed in Supabase, assumed to exist) |
| `batches` | Planned distribution events | date, barangay, `created_by` |
| `batch_donations` | Donations grouped into a batch | unique `(batch_id, donation_id)` |
| `batch_beneficiaries` | Households grouped into a batch | unique `(batch_id, household_id)` |
| `notifications` | In-app notifications | `user_id` → `profiles` (cascade), title, body, read state |
| `privacy_requests` | Beneficiary data-subject requests (RA 10173) | `user_id` → `profiles`; `kind` (`access`/`correction`/`erasure`/`objection`/`portability`), `status`, `admin_note`, `resolved_at` |
| `news` | Updates + photos for donors | `title`, `body`, `image_url`, `image_urls text[]`, `published`, `created_by` |
| `aid_limit_settings` | Global aid limit | one row (`id boolean check`) |
| `admin_invite_codes` | Admin registration codes | used by admin signup |
| `ris`, `ris_items` | Requisition / issuance slips | created and managed directly in Supabase |

### Relationships

```mermaid
erDiagram
  auth_users ||--|| profiles : "id"
  profiles ||--o{ donations : "donor_id"
  profiles ||--o{ donation_flags : "donor_id"
  profiles ||--o{ notifications : "user_id"
  profiles ||--o{ privacy_requests : "user_id"
  auth_users ||--|| beneficiaries : "id"
  beneficiaries ||--o{ distributions : "household_id"
  donations ||--o{ distributions : "donation_id"
  donations ||--o{ donation_flags : "donation_id"
  batches ||--o{ batch_donations : "batch_id"
  batches ||--o{ batch_beneficiaries : "batch_id"
  donations ||--o{ batch_donations : "donation_id"
  beneficiaries ||--o{ batch_beneficiaries : "household_id"
```

### Archive pattern

Records are never hard-deleted from the live lists. Instead they are archived:

- `donations`: `status = 'archived'` + `archived_at`
- `distributions`: `archived_at is not null`
- `beneficiaries`: `status = 'archived'` + `archived_at`
- `donation_flags`: `status = 'archived'` + `archived_at`
- `profiles` (donors): `archived_at`

`ArchiveTab` shows them all in one place with **Restore** and **Delete forever**
(via the `delete_archived_record` RPC).

## 7. Key business flows

### Donation → inventory (stock only moves through donations)

1. Admin records a donation in `DonationsTab` (`donations` row, donor linked by id
   or name, barangay, category, quantity, unit, expiry).
2. A trigger `sync_donation_stock` runs on insert/update/delete:
   - confirmed insert → `adjust_inventory_stock(+qty)`
   - update → `-old qty` then `+new qty`
   - delete/archive → `-qty`
3. `sync_inventory_expiration` keeps the item's earliest expiry date in sync.
4. Only positive whole numbers count (`positive_whole_qty`); invalid quantities
   are ignored, never stripped into a positive number.
5. **Claims/distributions never subtract stock.** Stock moves only when a
   confirmed donation is recorded, corrected, or archived.

### Aid assignment → release

1. Staff verify a household (`verify_household` RPC) in `BeneficiaryRegistryTab`.
2. Staff assign aid (`distributions` row with serial number / QR) - verified in
   `VerifyAssignModal`.
3. Aid limits are enforced in the database (`beneficiary_aid_limit_for`,
   `beneficiary_aid_used`, `enforce_beneficiary_aid_limit_on_insert`,
   `release_distribution`).
4. The household opens their QR or enters the code (`BeneficiaryClaimForm`), and
   staff release it (`release_distribution(p_code)`) in `ReviewDistributionsTab`.
5. Assigning or releasing aid does **not** change inventory.

### Batches

`BatchManagementTab` + `BatchFormModal` group confirmed donations and
beneficiaries into one distribution event. Duplicate-prevention triggers stop the
same donation or household from being in two active batches. Reused QRs are
detached rather than deleted.

### Beneficiary lifecycle

Registration (auth signup with a required Data Privacy consent + household row) → verification → optional barangay
transfer / deceased marking → archive (`status = 'archived'`, may return
distribution stock via `return_distribution_stock`) → restore from Archive.

### Donor account lifecycle

- **Archive**: set `profiles.archived_at` (Admin → Donor registry → Archive). The
  donor disappears from donor lists, is blocked from sign-in, and can be restored
  from Archive.
- **Delete forever**: `delete_archived_record('donor', id)` / `admin_delete_donor`
  removes the login (`auth.users` → cascades to `profiles`) but keeps donation
  history (`donations.donor_id` becomes null).

### Notifications

Triggers call `push_notification` for: household verified, aid assigned, batch
household, donation recorded for a donor (generic message - no item or health
details), donation distributed to donor, and comment replies. `admin_send_message`
also writes an `admin_message` notification when staff start a new thread.

The donor and household portals read notifications with `NotificationBell`. The
admin portal uses `AdminInboxBell` (comments waiting for a reply) and the
`AdminMessages` page (all threads). `PortalInboxBell` is an older chat-style
variant that is not mounted in any route.

### Data privacy (RA 10173)

- Beneficiary sign-up requires accepting the privacy notice; a trigger copies the
  consent time and notice version from signup metadata into `profiles`.
- `/privacy` (`PrivacyNotice.jsx`) is the public notice: what is collected, why,
  retention, rights, and breach reporting.
- Settings → Privacy (`PrivacySettings.jsx`) shows consent status, exports the
  account's data as JSON, and files `privacy_requests` (correction, erasure,
  access, objection, portability).
- Staff review requests in `PrivacyRequestsCard` on the Individual aid page.
- Blood/health donation entries require explicit consent in `DonationsTab`, and
  the Donors report flags them as sensitive.
- An approved erasure request is carried out through the existing archive /
  delete-forever flow, so audit records are not lost by accident.

### Realtime

`NotificationBell` and the admin stock screens subscribe through Supabase
Realtime (`postgres_changes`). The table must be in the `supabase_realtime`
publication: `notifications` (`20261206_notifications.sql`) and `inventory`
(`20261214_inventory_realtime.sql`). `useRealtimeTable` debounces reloads.

### News

Admins post news in `NewsTab` (title, body, one or many photos uploaded to the
`news` bucket). The donor dashboard and admin overview show it through
`NewsCarousel`, which auto-advances one frame per photo and loops through posts.

## 8. Storage buckets

| Bucket | Public read | Who writes | Used for |
| --- | --- | --- | --- |
| `avatars` | yes | donor / beneficiary (own) | profile photos |
| `news` | yes | admin only | news photos |

## 9. Frontend structure

```
src/
  App.jsx                 routes
  main.jsx                React root + BrowserRouter
  index.css               Tailwind + CSS variables + dark theme rules
  pages/
    LandingPage.jsx
    PrivacyNotice.jsx     public RA 10173 notice (/privacy)
    auth/ResetPassword.jsx
    donor/                DonorLogin, DonorDashboard, DistributionStatus
    beneficiary/          Login, Register, Dashboard, ClaimForm, AidHistory, PrivacySettings
    admin/                all admin screens (see routes)
  components/
    PortalGuard.jsx       portal separation
    PortalThemeScope.jsx  applies .dark per signed-in account
    PinGate.jsx           admin PIN lock
    OfflineStatus.jsx
    ui/                   shared cards, buttons, map, carousel, badges, avatar…
  lib/
    supabase.js           client (anon key from .env)
    portalRole.js         portal sign-in / role checks
    theme.js              per-account light/dark preference
    offlineQueue.js       offline caching + queued writes
    adminGroups.js        admin sidebar groups
    aidLimits.js, aidStatus.js, inventoryReturns.js, claimQr.js, expiry.js,
    donorDisplay.js, notifications.js, privacy.js, staffIdentity.js,
    useRealtimeTable.js, print.js, …
```

### Styling and theming

- Tailwind utilities + CSS variables (`--tone-*`, `--cat-*`, `--beneficiary*`).
- Dark mode is a `.dark` class on `<html>`, applied only while a portal layout is
  mounted (`PortalThemeScope` for donor/beneficiary, `AdminLayout` for admin).
- Theme choice is stored per account: `bantayayuda-theme:<userId>`.
- Mobile layouts use bottom navigation; desktop uses the sidebar.

## 10. Database conventions

- Every change is a **new file** in `supabase/migrations/` named
  `YYYYMMDD_short_description.sql`, run in the Supabase SQL Editor. Each file
  should be idempotent ("safe to re-run": `if not exists`, `drop … if exists`,
  `create or replace`).
- `supabase/schema.sql` is the original base snapshot; migrations layer on top.
- Every table has RLS enabled with explicit policies. Admin access goes through
  `public.is_admin()`.
- `security definer` functions set `search_path = public`.
- Guard migrations against older deployments (skip tables/columns that do not
  exist yet).

## 11. Environment and deployment

- `.env` (not committed): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  (see `.env.example`).
- Build: `npm run build`. Dev: `npm run dev`. Preview: `npm run preview`.
- Vercel: build `dist/`; `vercel.json` rewrites `/donor/*`, `/beneficiary/*`,
  `/admin/*`, and `/reset-password` to `index.html` so email deep links work.
- `public/404.html` + the restore script in `index.html` do the same on GitHub
  Pages-style static hosts.
- Supabase → Authentication → URL Configuration must list the deployed domain in
  **Site URL** and **Redirect URLs**, or email links fall back to the wrong URL.
- After deploying, the PWA may still show the old build - hard refresh (Ctrl+F5)
  or reopen the app.

## 12. Known gotchas (read before changing)

1. **Admin sidebar groups are hardcoded** in `GROUPS` inside
   `AdminDashboard.jsx`. Adding a destination to `ADMIN_NAV` in
   `adminGroups.js` is not enough - add it to `GROUPS` too.
2. **Map stacking**: the map container is `z-[35]`, phone bottom navigation is
   `z-[38]`, PIN controls are `z-40`, drawers `z-50`. Keep the bottom nav above
   the map so its buttons stay tappable.
3. **Foreign keys to `profiles`** must use `on delete set null` for historical
   records (donations, comments, staff links), or account deletion will fail.
4. **Stock trigger**: any update to a confirmed donation re-runs the stock sync.
   It nets to zero when only unrelated columns change, but do not delete
   confirmed donations casually.
5. **RLS failures are silent**: a blocked DELETE/UPDATE returns zero rows with no
   error. Always check returned rows (`.select()`), not just `error`.
6. `inventory`, `ris`, and `ris_items` are created/maintained in Supabase
   directly - the repo has no `create table` for them.
7. `src/lib/supabase.js` currently prints debug console lines (Supabase URL and
   whether the key exists). Safe to remove when cleaning up.
8. `dist/` is build output - never edit it by hand.
9. **Realtime needs the publication**: a table must be added to
   `supabase_realtime` (`20261206_notifications.sql`, `20261214_inventory_realtime.sql`)
   before `postgres_changes` events arrive. RLS still applies to realtime.

## 13. How an AI assistant should work on this repo

1. Read `src/App.jsx`, the affected page, and the related migration(s) first.
2. Keep UI changes consistent with the existing Tailwind style and Bisaya/English
   tone of the product.
3. Never bypass RLS by putting the service key in the frontend.
4. Add schema changes as a new idempotent migration - do not edit old ones.
5. Run `npm run build` before finishing; fix any error it reports.
6. Summarize which files changed and which migration must be run in Supabase.
