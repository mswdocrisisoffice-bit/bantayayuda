# BantayAyuda - Use Case Guide

> Companion to `docs/SYSTEM_ARCHITECTURE.md`. Hand both files to Claude before
> asking it to add, change, or review a feature. This guide describes **who does
> what, when, and what must stay true afterwards**; the architecture guide
> describes how the code is built.

## 1. Purpose and scope

BantayAyuda is a relief-goods and aid-distribution tracking PWA for the MSWDO of
Manolo Fortich, Bukidnon (22 barangays). This document covers:

- Every actor that interacts with the system
- Every user-visible use case (goal, trigger, flow, exceptions, result)
- System/background use cases (triggers, RLS, offline sync, notifications)
- Business invariants that no change may break
- Out-of-scope behaviour, so Claude does not invent features

It is **not** a UI specification. Labels and layouts may change; the flows and
rules below are the contract.

---

## 2. Actors and stakeholders

| Actor | Type | Description |
| --- | --- | --- |
| **Public visitor** | Primary | Anyone on the landing page. No account. Sees only confirmed, public, non-archived donations and barangay coverage. |
| **Donor** | Primary | Registered account with `profiles.role = 'donor'`. Can see their donations, distribution status, news, and leave notes. |
| **Household head / beneficiary** | Primary | Registered account with `profiles.role = 'beneficiary'` linked to one `beneficiaries` row. Receives aid and shows a QR code. |
| **MSWDO staff / admin** | Primary | Account with `profiles.role = 'admin'`. Records donations, verifies households, assigns/releases aid, manages stock, reports, news, and archives. |
| **Supabase** | Supporting system | Auth (email/password), PostgreSQL + Row Level Security, Storage (`avatars`, `news`), Realtime. |
| **Service worker / PWA** | Supporting system | Caches the app shell, queues offline donation writes, enables installation. |
| **Vercel / static host** | Supporting system | Serves the built SPA and rewrites deep links to `index.html`. |

**Stakeholder goals**

- **MSWDO leadership:** accurate stock, auditable aid distribution, reports for
  official use, no duplicate aid.
- **Staff:** fast encoding, fewer mistakes, workable on a phone, usable offline
  for donation entry.
- **Donors:** transparency on where their donation went.
- **Households:** clear status of their aid and a simple way to claim it.

---

## 3. System context

```mermaid
flowchart LR
  PV[Public visitor] -->|browse| SYS
  D[Donor] -->|login, view, comment| SYS
  H[Household / beneficiary] -->|register, view QR, message| SYS
  S[MSWDO staff] -->|manage| SYS
  SYS[BantayAyuda PWA] -->|auth, data, storage| SB[(Supabase)]
  SYS -->|offline cache / queue| SW[Service worker]
  SYS -->|served by| VH[Vercel / static host]
```

---

## 4. Use case map

```mermaid
flowchart TB
  subgraph Public
    P1[UC-P01 Browse public dashboard]
    P2[UC-P02 Choose a portal]
  end
  subgraph Donor
    D1[UC-D01 Register / sign in]
    D2[UC-D02 View donor dashboard]
    D3[UC-D03 Track distribution status]
    D4[UC-D04 Comment on a donation]
  end
  subgraph Household
    H1[UC-H01 Register household]
    H2[UC-H02 Complete household details]
    H3[UC-H03 View aid and QR]
    H4[UC-H04 View aid history]
    H5[UC-H05 Message the MSWDO]
  end
  subgraph Staff
    A1[UC-A01 Sign in and PIN lock]
    A2[UC-A02 Overview dashboard]
    A3[UC-A03 Record / correct / archive donation]
    A4[UC-A04 Verify household]
    A5[UC-A05 Assign aid individually]
    A6[UC-A06 Plan batch distribution]
    A7[UC-A07 Release aid by QR]
    A8[UC-A08 Decline assigned aid]
    A9[UC-A09 Configure aid limits]
    A10[UC-A10 Review distribution record]
    A11[UC-A11 Manage inventory]
    A12[UC-A12 Reports / RIS / report generator]
    A13[UC-A13 Reply to messages]
    A14[UC-A14 Publish news]
    A15[UC-A15 Archive / restore / delete forever]
    A16[UC-A16 Manage donor registry]
    A17[UC-A17 Transfer / deceased / archive household]
    A18[UC-A18 Manage staff profile]
    A19[UC-A19 Handle sensitive data - RA 10173]
  end
  subgraph System
    S1[UC-S01 Stock sync]
    S2[UC-S02 Aid-limit enforcement]
    S3[UC-S03 Duplicate-batch prevention]
    S4[UC-S04 Notifications]
    S5[UC-S05 Offline queue and sync]
    S6[UC-S06 Portal separation and RLS]
    S7[UC-S07 Realtime refresh]
  end
```

---

## 5. Use case catalog

| ID | Use case | Primary actor | Goal | Priority |
| --- | --- | --- | --- | --- |
| UC-P01 | Browse public dashboard | Public visitor | See public donations, map, totals | High |
| UC-P02 | Choose a portal | Public visitor | Reach donor / beneficiary / admin login | High |
| UC-D01 | Register or sign in as donor | Donor | Get a donor session | High |
| UC-D02 | View donor dashboard | Donor | See own donations, status, news | High |
| UC-D03 | Track distribution status | Donor / public | See where a donation went | Medium |
| UC-D04 | Comment on a donation | Donor | Ask or note something to staff | Medium |
| UC-H01 | Register household | Household | Create account + household row | High |
| UC-H02 | Complete household details | Household | Keep registry data current | High |
| UC-H03 | View aid and QR | Household | Know what aid is ready and show QR | High |
| UC-H04 | View aid history | Household | See past aid | Medium |
| UC-H05 | Message the MSWDO | Household | Ask staff a question | Medium |
| UC-A01 | Staff sign in and PIN lock | Staff | Secure workspace access | High |
| UC-A02 | Overview dashboard | Staff | Snapshot of operations | Medium |
| UC-A03 | Record / correct / archive donation | Staff | Keep stock and records accurate | High |
| UC-A04 | Verify household | Staff | Confirm a household is real | High |
| UC-A05 | Assign aid individually | Staff | Give a QR to one household | High |
| UC-A06 | Plan batch distribution | Staff | Give aid to many households at once | High |
| UC-A07 | Release aid by QR | Staff | Hand over aid and record it | High |
| UC-A08 | Decline assigned aid | Staff | Cancel a wrong assignment | Medium |
| UC-A09 | Configure aid limits | Staff | Cap aid per household | Medium |
| UC-A10 | Review distribution record | Staff | Audit what was actually released | High |
| UC-A11 | Manage inventory | Staff | See stock on hand and expiries | High |
| UC-A12 | Reports, RIS, report generator | Staff | Produce official documents | Medium |
| UC-A13 | Reply to messages | Staff | Answer donors/households | Medium |
| UC-A14 | Publish news | Staff | Inform donors | Low |
| UC-A15 | Archive / restore / delete | Staff | Remove and recover records safely | High |
| UC-A16 | Manage donor registry | Staff | Keep donor accounts tidy | Medium |
| UC-A17 | Transfer / deceased / archive household | Staff | Handle household lifecycle | Medium |
| UC-A18 | Manage staff profile | Staff | Set the name on records | Low |
| UC-A19 | Handle sensitive donation data (RA 10173) | Staff | Lawful, consented blood/health data | High |
| UC-S01 | Stock synchronization | System | Move stock only through donations | Critical |
| UC-S02 | Aid-limit enforcement | System | Block over-limit aid | Critical |
| UC-S03 | Duplicate-batch prevention | System | One donation/household per active batch | High |
| UC-S04 | Push notifications | System | Tell users about events | Medium |
| UC-S05 | Offline queue and sync | System | Never lose an offline donation | High |
| UC-S06 | Portal separation and RLS | System | Enforce access in the database | Critical |
| UC-S07 | Realtime refresh | System | Show changes without reload | Medium |

---

## 6. Detailed use cases

### UC-P01 - Browse public dashboard

- **Actor:** Public visitor. **Screens:** `/` (`LandingPage.jsx`).
- **Goal:** Understand the programme and see recent public donations.
- **Preconditions:** None.
- **Main flow:**
  1. Visitor opens `/`.
  2. System shows role entry points and the public feed/map.
  3. System lists only **confirmed**, **public**, **non-archived** donations with
     donor names masked to the first letter.
  4. Visitor may open the barangay map of the 22 barangays.
- **Alternate flows:** No donations → empty state. Supabase unreachable → the
  cached/empty state is shown; no private data is ever exposed.
- **Postconditions:** Nothing is written.
- **Rules:** The anon key must not be able to read full donor names, private
  donations, or unconfirmed records. Public reads go through the public
  RPC/view created in `20261128_public_and_donor_privacy.sql`, not raw tables.

### UC-P02 - Choose a portal

- **Actor:** Public visitor. **Screens:** `/`.
- **Goal:** Reach the correct login/registration.
- **Main flow:** Visitor picks Donor → `/donor/login`, Household →
  `/beneficiary/login`, or Administrator → `/admin/login`.
- **Postconditions:** Visitor lands on the chosen portal.
- **Rules:** Portals stay visually and functionally separate (green donor, blue
  beneficiary, red admin).

---

### UC-D01 - Register or sign in as donor

- **Actor:** Donor. **Screens:** `/donor/login` (`DonorLogin.jsx`).
- **Goal:** Create or open a donor account.
- **Preconditions:** None for registration.
- **Main flow (register):**
  1. Donor switches to Register.
  2. Enters name, email, password, confirmation.
  3. System checks password strength and match.
  4. `supabase.auth.signUp` creates `auth.users`; trigger `handle_new_user`
     creates `profiles` with `role = 'donor'`.
  5. Donor confirms email if confirmation is enabled, then signs in.
- **Main flow (sign in):** Email + password → session → redirect to
  `/donor/dashboard`.
- **Alternate flows:** Weak/mismatched password → inline error. Wrong password →
  error, no session. Archived donor (`profiles.archived_at`) → rejected and any
  session is signed out by `PortalGuard`.
- **Postconditions:** A donor session exists.
- **Rules:** A donor account must never create a household row or enter the
  beneficiary/admin portal (see `20261128_portal_role_separation.sql`).

### UC-D02 - View donor dashboard

- **Actor:** Donor. **Screens:** `/donor/dashboard` (`DonorDashboard.jsx`,
  `PortalThemeScope`).
- **Goal:** See own donations, their distribution status, news, and notes.
- **Preconditions:** Signed in as donor.
- **Main flow:**
  1. System loads the donor's profile, donations, stock hints, news, and flags.
  2. Donor sees each donation and whether it was distributed.
  3. Donor sees the news carousel (one frame per photo, looping).
  4. Donor can open distribution status and the message thread.
- **Postconditions:** Read-only; theme preference may be saved per account.
- **Rules:** RLS restricts rows to the donor's own data. The household name in
  distribution results is first-name only (`donor_donation_distribution`).

### UC-D03 - Track distribution status

- **Actor:** Donor (public route). **Screens:** `/donor/status`
  (`DistributionStatus.jsx`).
- **Goal:** Check the status of a donation by its reference.
- **Main flow:** Donor enters/opens the reference → system returns the
  distribution state.
- **Rules:** Never expose household full names or contact details.

### UC-D04 - Comment on a donation

- **Actor:** Donor. **Screens:** Donor dashboard thread, `PortalInboxBell`.
- **Goal:** Leave a note or question on a donation.
- **Main flow:**
  1. Donor writes a message (max 500 characters).
  2. System inserts a `donation_flags` row with `donor_id`, optional
     `donation_id`, `kind`, and `message`.
  3. Admin sees it in the inbox bell / Messages; replies are stored on the same
     row and pushed back to the donor.
- **Postconditions:** One open flag exists until staff resolves/archives it.
- **Rules:** A donor may only create/read their own flags; only admins may read
  all flags and reply.

---

### UC-H01 - Register household

- **Actor:** Household. **Screens:** `/beneficiary/register`
  (`BeneficiaryRegister.jsx`).
- **Goal:** Create a beneficiary account and household registry row.
- **Main flow:**
  1. Household enters name, username, email, password, barangay, and initial
     household details.
  2. `auth.signUp` creates the account; `handle_new_user` creates `profiles`
     with `role = 'beneficiary'`.
  3. System inserts one `beneficiaries` row linked to the user id.
- **Alternate flows:** Duplicate username/email → error. Donor/admin account
  trying to create a household → blocked by RLS.
- **Postconditions:** Unverified household in the registry.
- **Rules:** One account = one household row. Beneficiaries maintain details
  only; they never pick items or file claims (staff assign aid).

### UC-H02 - Complete household details

- **Actor:** Household. **Screens:** `/beneficiary/dashboard` → Profile →
  Household details.
- **Goal:** Give staff accurate verification data.
- **Main flow:**
  1. Household fills head's full name, barangay, address, contact number, 4Ps
     status, and family members (name, relation, age, sex).
  2. Member count becomes `beneficiaries.household_size`.
  3. Save updates the existing row (not a new one).
- **Postconditions:** Registry shows the latest details to staff.
- **Rules:** Only the owning household may update its row; staff read it.

### UC-H03 - View aid and QR

- **Actor:** Household. **Screens:** Beneficiary dashboard, "My aid & QR".
- **Goal:** Know what aid is ready and present the claim QR.
- **Main flow:**
  1. Staff assigns aid → a `distributions` row with `serial_number`.
  2. Dashboard refreshes in realtime.
  3. Household sees item, quantity, status, the QR (`ClaimQr.jsx`) and the
     readable code. QR payload is `BANTAYAYUDA-CLAIM:<serial_number>`.
  4. Household shows the QR to staff, who releases it.
- **Alternate flows:** Aid declined → disappears from the dashboard and moves to
  Archive. Aid released → shown as received, no QR.
- **Rules:** The household cannot release its own aid; only staff can.

### UC-H04 - View aid history

- **Actor:** Household. **Screens:** `/beneficiary/history` (`AidHistory.jsx`).
- **Goal:** See past and current aid records.
- **Main flow:** List assigned/released/archived aid with dates and status.

### UC-H05 - Message the MSWDO

- **Actor:** Household. **Screens:** Beneficiary dashboard message panel,
  `PortalInboxBell`.
- **Goal:** Ask staff a question.
- **Main flow:** Household writes a message → `donation_flags` row with
  `beneficiary_id` → admin replies → household sees the reply.
- **Rules:** Same ownership rules as UC-D04.

---

### UC-A01 - Staff sign in and PIN lock

- **Actor:** Staff. **Screens:** `/admin/login` (`AdminLogin.jsx`), `PinGate`.
- **Goal:** Open a secure workspace session on a shared device.
- **Preconditions:** Account has `profiles.role = 'admin'`.
- **Main flow:**
  1. Staff enters email + password (needs internet).
  2. `PortalGuard role="admin"` checks the role; non-admins are rejected.
  3. Staff sets or enters a 4-6 digit device PIN.
  4. Workspace opens at `/admin/dashboard`.
- **Alternate flows:**
  - Register staff: Admin login → Register with the single MSWDO invite code;
    the database validates the code (`admin_invite_codes`), not just metadata.
  - Forgot PIN → sign in again (needs internet).
  - 5 wrong PIN attempts → 30-second lockout.
  - 5 minutes in background → auto-lock.
- **Postconditions:** Unlocked admin session on this device.
- **Rules:** The PIN is a local convenience lock, not a replacement for the
  password. Never display the MSWDO code in the app.

### UC-A02 - Overview dashboard

- **Actor:** Staff. **Screens:** `/admin/dashboard` (`AdminDashboard.jsx`).
- **Goal:** See the operational snapshot.
- **Main flow:**
  1. Stat cards: total donations recorded, registered households, barangays
     covered.
  2. Barangay aid map.
  3. Stock alerts: out of stock, ≤ 10 units, expiring within 30 days.
  4. Inbox bell for unanswered comments.
  5. Data refreshes every 30 seconds and on tab return; manual Refresh.
- **Rules:** Archived records are excluded. Assigned aid counts as confirmed but
  only counts as received after release. Barangay spelling variants are merged.

### UC-A03 - Record, correct, or archive a donation

- **Actor:** Staff. **Screens:** `/admin/donations` (`DonationsTab.jsx`),
  `/admin/inventory` → stock details.
- **Goal:** Keep the donation ledger and stock accurate.
- **Main flow (record):**
  1. Donations → Record donation.
  2. Choose category/item (priority list shows low/out-of-stock items).
  3. Enter donor (or Anonymous), quantity, unit, expiry, barangay, recorder.
  4. Optionally tick **Keep donor private**.
  5. For blood/health-related items, tick the **Data Privacy Act** consent box
     (see UC-A19).
  6. Save → row saved as `confirmed` → `sync_donation_stock` increases
     Inventory immediately.
- **Main flow (correct):** Inventory → item → View donors → Edit → change
  quantity/item/expiry → trigger reverses the old quantity and applies the new.
- **Main flow (archive):** Archive the donation → `status = 'archived'`,
  `archived_at` set → stock decreases → hidden from inventory/reports/public.
- **Alternate flows:** Offline → saved to the device queue and uploaded later
  (UC-S05). Invalid quantity (zero/negative/fraction) → ignored by
  `positive_whole_qty`.
- **Postconditions:** `donations` and `inventory` agree.
- **Rules:** Stock moves **only** through donations (confirmed insert,
  correction, archive/delete). Claims and releases never change stock. Blood or
  health-related items require the donor's explicit consent (RA 10173) before
  the form can be submitted; never put medical details in public fields.

### UC-A04 - Verify household

- **Actor:** Staff. **Screens:** `/admin/batches/individual`
  (`BeneficiaryRegistryTab.jsx`).
- **Goal:** Confirm a registered household before giving aid.
- **Main flow:**
  1. Staff open a household from the registry.
  2. Staff check details and tap Verify.
  3. `verify_household` RPC marks it verified and pushes a notification.
- **Postconditions:** Household is eligible for aid assignment.
- **Rules:** Verification requires internet. Staff see last-seen/activity
  (admin-only), never email/phone in that view.

### UC-A05 - Assign aid individually

- **Actor:** Staff. **Screens:** Individual aid → Verify & assign
  (`VerifyAssignModal.jsx`).
- **Goal:** Give one household (or walk-in) a QR for an item.
- **Preconditions:** Household verified (or auto-verified during the flow).
- **Main flow:**
  1. Choose household, item, quantity, and donation source.
  2. Aid-limit check runs (UC-S02).
  3. System creates a `distributions` row: `serial_number`, status
     `confirmed`, `assigned_by`.
  4. QR appears in the household's **My aid & QR** immediately.
- **Alternate flows:** Limit reached → assignment blocked with a warning.
  Existing unreleased QR for the same item → reused, not duplicated.
- **Postconditions:** One assigned (unreleased) aid record.
- **Rules:** No e-signature step. Assignment never changes inventory.

### UC-A06 - Plan batch distribution

- **Actor:** Staff. **Screens:** `/admin/batches` (`BatchManagementTab.jsx`,
  `BatchFormModal.jsx`).
- **Goal:** Plan one event for many households.
- **Main flow:**
  1. Create a batch: date, barangay, confirmed donations.
  2. System lists registered beneficiary accounts in that barangay.
  3. Staff select households; unverified ones are verified automatically.
  4. For each donation enter **Qty / household** or **Split total** (e.g. 5000
     for 5 households = 1000 each; remainder shown).
  5. Quantities are checked against the donation record and inventory on hand.
  6. System creates one QR per household per item and links
     `distributions.batch_id`.
  7. Move the batch Pending → Ongoing → Completed as aid is released.
- **Alternate flows:** Donation or household already in another active batch →
  rejected (UC-S03). Quantity exceeds donation/inventory → blocked.
  Reused QR → detached rather than deleted.
- **Postconditions:** Batch with `batch_donations`, `batch_beneficiaries`, and
  linked distributions.
- **Rules:** Batch distribution is the only place to assign aid to multiple
  households. Only accounts in another active batch are disabled.

### UC-A07 - Release aid by QR

- **Actor:** Staff. **Screens:** `/admin/distribution`
  (`ReviewDistributionsTab.jsx`), `QrScanField`.
- **Goal:** Hand over aid and record it permanently.
- **Main flow:**
  1. Staff scan the household QR or type the code.
  2. System finds the unreleased distribution.
  3. Staff confirm **Give this aid & confirm release**.
  4. `release_distribution(p_code)` checks aid limits, sets
     `released_at` / `released_by`.
- **Alternate flows:** Already released → rejected (a QR releases once). Over
  limit → rejected. Unknown code → error.
- **Postconditions:** Aid appears in the Distribution record; household sees it
  as received.
- **Rules:** Requires internet. Releasing never changes inventory.

### UC-A08 - Decline assigned aid

- **Actor:** Staff. **Screens:** Release aid review.
- **Goal:** Cancel a wrong assignment.
- **Main flow:** Staff tap **Decline / cancel this aid** → record is archived →
  QR disappears from the household dashboard → aid-limit slot is freed.
- **Postconditions:** Archived distribution, recoverable from Archive.
- **Rules:** Cannot cancel aid that was already released.

### UC-A09 - Configure aid limits

- **Actor:** Staff. **Screens:** `/admin/aid-limits` (`AidLimitsTab.jsx`).
- **Goal:** Cap aid per household.
- **Main flow:**
  1. Set the global default maximum in `aid_limit_settings`.
  2. Optionally set `beneficiaries.aid_limit_override` for one household.
  3. Choose period: lifetime, yearly, or monthly.
- **Rules:** An assigned QR uses a slot; released aid stays counted within the
  period; archived records free the slot. The database rejects assignments and
  releases that would exceed the limit (`beneficiary_aid_limit_for`,
  `beneficiary_aid_used`, `enforce_beneficiary_aid_limit_on_insert`,
  `release_distribution`).

### UC-A10 - Review distribution record

- **Actor:** Staff. **Screens:** `/admin/distribution-record`
  (`DistributionRecordTab.jsx`).
- **Goal:** Audit what was actually handed over.
- **Main flow:** List every released QR with item, quantity, household,
  barangay, batch, release date/time, releasing staff, code. **What was
  distributed** totals quantity per item/unit. Filter → print. (CSV export of
  the open Reports tab is in UC-A12.)
- **Rules:** Assigned but unreleased aid is excluded.

### UC-A11 - Manage inventory

- **Actor:** Staff. **Screens:** `/admin/inventory` (`InventoryTab.jsx`,
  `Stockdetailsmodal.jsx`).
- **Goal:** See stock on hand and the donations behind each item.
- **Main flow:** View items with quantity, unit, earliest expiry, low/out
  badges. Open an item → donors behind it → edit/correct the source donation.
- **Rules:** Inventory is maintained by triggers from donations; the UI corrects
  the donation, not the stock directly. `inventory` is managed in Supabase.

### UC-A12 - Reports, RIS, and report generator

- **Actor:** Staff. **Screens:** `/admin/reports` (`ReportsTab.jsx`),
  `/admin/ris` (`RisTab.jsx`), `/admin/report-generator`
  (`ReportGenerator.jsx`, `ReportCharts.jsx`, `PrintableReport.jsx`).
- **Goal:** Produce official documents.
- **Main flow:**
  - Date filter: Today, Yesterday, Last 7 days, This month, All time, or a
    custom From/To range. **Days with activity** jumps to one day.
  - Tabs: Charts & insights, Weekly summary, Stock status, Beneficiaries,
    Barangay summary, Donors, Donor registry.
  - **Weekly summary:** Monday–Sunday totals (donations, items, aid assigned,
    aid released, households served, donors) with per-day, per-barangay,
    per-donor, and households-served tables; Previous / Next / This week
    navigation. It ignores the date filter above.
  - Beneficiaries: all registered households (including "No aid yet"),
    claimed vs unclaimed counts, walk-in records.
  - Barangay summary: donations from + aid given to each barangay in range.
  - Donors: each registered donor's donations grouped by item (all time).
  - **Download CSV** exports the open tab: beneficiaries, barangays, donors,
    stock, registry, weekly summary, or the donations behind the charts.
  - Print report prints the formal report document (filtered donations,
    distributions, inventory, beneficiaries, and date range). When the Weekly
    summary tab is open, the weekly summary is printed before it.
  - RIS: create, issue, track Requisition and Issue Slips.
  - Report generator: editable accomplishment report for print/PDF.
- **Rules:** Staff reports keep full names (official use); public/donor views do
  not. There is no scheduled or emailed report - everything is generated on
  demand. CSV is plain text meant for Excel / Google Sheets; it is not a
  readable document when opened in Notepad or a code editor.

### UC-A13 - Reply to messages

- **Actor:** Staff. **Screens:** `/admin/messages` (`AdminMessages.jsx`),
  `AdminInboxBell`.
- **Goal:** Answer donor/household notes.
- **Main flow:** Open inbox → choose thread → reply → update flag status.
- **Rules:** Admin-only page. Realtime subscription on `donation_flags`.

### UC-A14 - Publish news

- **Actor:** Staff. **Screens:** `/admin/news` (`NewsTab.jsx`).
- **Goal:** Inform donors.
- **Main flow:** Create post (title, body, one or many photos uploaded to the
  `news` bucket) → publish → shows in donor dashboard and admin overview through
  `NewsCarousel`.
- **Rules:** Only admins write to the `news` bucket.

### UC-A15 - Archive, restore, or delete forever

- **Actor:** Staff. **Screens:** `/admin/archive` (`ArchiveTab.jsx`).
- **Goal:** Remove records without losing history, and purge when intended.
- **Main flow:**
  1. Lists archived donations, distributions, beneficiaries, comments, donors.
  2. **Restore** clears the archive fields and re-runs stock sync where relevant.
  3. **Delete forever** calls `delete_archived_record(kind, id)`.
- **Postconditions:** Restored records return to live lists; deleted records are
  gone permanently.
- **Rules:** Permanent deletion is irreversible and must be confirmed. Archiving
  a confirmed donation removes its stock.

### UC-A16 - Manage donor registry

- **Actor:** Staff. **Screens:** Reports → Donor registry (`DonorRegistry.jsx`,
  `PrivateDonorList.jsx`).
- **Goal:** Keep donor accounts and privacy settings tidy.
- **Main flow:** View donors; enable a private donation for the aid-source picker
  (shows first initial only); archive a donor (`profiles.archived_at`); restore;
  delete forever (`admin_delete_donor` → removes login, keeps donations with
  `donor_id = null`).
- **Rules:** Archived donors cannot sign in. Historical donations must survive
  account deletion.

### UC-A17 - Transfer, mark deceased, or archive a household

- **Actor:** Staff. **Screens:** Beneficiary registry.
- **Goal:** Keep the household registry accurate.
- **Main flow:** Transfer to another barangay / mark deceased
  (`20261203_beneficiary_transfer_deceased.sql`) or archive
  (`status = 'archived'`, may return distribution stock via
  `return_distribution_stock`) → restore from Archive if needed.
- **Rules:** Archived households are excluded from active lists and batches.

### UC-A18 - Manage staff profile

- **Actor:** Staff. **Screens:** `/admin/staff-profile` (`StaffProfileTab.jsx`).
- **Goal:** Set the name that appears on saved records.
- **Main flow:** Edit display name → verify name → saved records carry it
  (`assigned_by`, `released_by`, `created_by`).

### UC-A19 - Handle sensitive personal data (Data Privacy Act, RA 10173)

- **Actor:** Beneficiary, donor, Staff. **Screens:** `/beneficiary/register`
  (`BeneficiaryRegister.jsx`), `/privacy` (`PrivacyNotice.jsx`), beneficiary
  Settings → Privacy (`PrivacySettings.jsx`), `/admin/donations`
  (`DonationsTab.jsx`), Individual aid privacy card (`PrivacyRequestsCard.jsx`),
  Admin → Manual (`AdminManual.jsx`, section "Data privacy and blood
  donations").
- **Goal:** Process personal data lawfully, especially blood/health and 4Ps
  information, which are **sensitive personal information** under RA 10173.
- **Trigger:** Creating an account, recording a donation, or asking about data.
- **Main flow:**
  1. Beneficiary registration shows the Data Privacy Notice and requires the
     consent checkbox before the account can be created. The consent timestamp
     and notice version are stored on `profiles` (`privacy_consent_at`,
     `privacy_consent_version`).
  2. An existing account can accept the current notice in Settings → Privacy
     (`record_my_consent` RPC).
  3. Anyone can read the full notice at `/privacy`: data collected, purpose,
     security, retention, rights, and breach reporting.
  4. A beneficiary can download their data (JSON) or file a `privacy_requests`
     row (correction, erasure, access, objection, portability).
  5. Staff review those requests in the privacy card on the Individual aid page
     and resolve or reject them with a note. Erasure is carried out through
     Archive / delete forever.
  6. When recording a donation, the form shows the RA 10173 notice. If the item
     is blood/health-related (Blood, Whole blood, Plasma, Platelets, Dugo), the
     consent panel appears and Save is blocked until **Donor consent obtained**
     is ticked.
- **Alternate flows:** Blood item without consent → error, nothing is saved.
  "Blood pressure monitors" is equipment, not a blood donation, so it does not
  trigger the consent panel.
- **Postconditions:** Beneficiary consent is recorded in the database. Blood
  donation consent is still only a staff attestation (no timestamp stored).
- **Rules:** Never put blood type, diagnosis, medical notes, or donor identity
  in public fields (description, news, public dashboard). Do not copy donor or
  beneficiary lists to personal phones, chats, or email. Report breaches to the
  MSWDO data protection officer.

---

### UC-S01 - Stock synchronization

- **Trigger:** Insert/update/delete of a donation.
- **Behaviour:** `sync_donation_stock`:
  - confirmed insert → `adjust_inventory_stock(+qty)`
  - update → `-old qty` then `+new qty`
  - archive/delete → `-qty`
- **Related:** `sync_inventory_expiration` keeps the earliest expiry.
- **Rules:** Only positive whole numbers count. Never add stock for claims.

### UC-S02 - Aid-limit enforcement

- **Trigger:** Assign aid, release aid.
- **Behaviour:** Database functions count assigned + released records in the
  configured period and reject anything over the limit.
- **Rules:** Never rely on the UI alone; RLS/guards are the boundary.

### UC-S03 - Duplicate-batch prevention

- **Trigger:** Adding a donation or household to an active batch.
- **Behaviour:** Unique constraints + triggers reject duplicates; reused QRs are
  detached, not deleted.

### UC-S04 - Push notifications

- **Trigger:** Household verified, aid assigned, batch household added, donation
  distributed to donor, comment reply.
- **Behaviour:** `push_notification` writes a `notifications` row; UI shows it in
  `NotificationBell` / `PortalInboxBell`.
- **Rules:** Notifications are per-user and cascaded on account deletion.

### UC-S05 - Offline queue and sync

- **Trigger:** Saving a donation while offline.
- **Behaviour:** `offlineQueue.js` stores the write on the device and uploads it
  when the connection returns; `OfflineStatus.jsx` shows the state.
- **Rules:** Only donation entry is queueable. Verification, assignment, and QR
  release require internet.

### UC-S06 - Portal separation and RLS

- **Trigger:** Every request.
- **Behaviour:** `PortalGuard` + `checkPortalRole()` keep UI portals separate and
  cache the role offline; PostgreSQL RLS is the real security boundary.
- **Rules:** Never put the service key in the frontend. Every table has RLS with
  explicit policies. Admin access uses `public.is_admin()`.

### UC-S07 - Realtime refresh

- **Trigger:** Aid assigned/released, new flag, etc.
- **Behaviour:** Supabase realtime subscriptions refresh the beneficiary
  dashboard and inbox bells without a reload.
- **Rules:** Realtime is a UX convenience; correctness still comes from RLS and
  database guards.

---

## 7. Business invariants (must never break)

1. **Stock moves only through donations** - confirmed insert, correction,
   archive/delete. Never through assignment, release, claims, or batches.
2. **One QR releases once** - `released_at` is set once; a second release is
   rejected.
3. **Aid limits are enforced in the database** - the UI may warn/disable, but
   the DB must reject.
4. **Archiving is reversible; permanent deletion is not** - only
   `delete_archived_record` purges, and only from Archive.
5. **Historical records survive account deletion** - FKs to `profiles` use
   `on delete set null`.
6. **Portals stay separate** - donor, beneficiary, admin roles cannot cross
   portals; RLS enforces it.
7. **Public views are masked** - first letter of donor name, first name of
   household head; no contact details.
8. **One account = one household row.**
9. **A donation/household can be in only one active batch.**
10. **RLS failures are silent** - code must check returned rows, not only
    `error`.
11. **Sensitive personal information needs explicit consent** - blood/health
    donations are blocked until staff attest the donor's consent (RA 10173),
    and medical details never go in public fields.

---

## 8. Out of scope / non-goals

- Beneficiaries choosing items or submitting claims (staff assign aid).
- A custom backend server (the browser talks directly to Supabase).
- Donor self-service account deletion (admin-driven).
- Editing old migrations (always add a new idempotent migration).
- Editing `dist/` by hand (build output).
- Storing the service-role key in the frontend.
- Scheduled or emailed reports (no server; reports are generated on demand).
- Storing a consent timestamp for blood donations (no schema change yet).

---

## 9. Use case → code map

| Area | Screens | Libraries / database |
| --- | --- | --- |
| Public | `LandingPage.jsx` | public RPC/view, `BarangayMap.jsx` |
| Donor | `donor/*.jsx` | `donorDisplay.js`, `donor_donation_distribution` |
| Household | `beneficiary/*.jsx` | `familyOptions.js`, `claimQr.js`, `ClaimQr.jsx` |
| Data privacy | `BeneficiaryRegister.jsx`, `PrivacyNotice.jsx`, `PrivacySettings.jsx`, `PrivacyRequestsCard.jsx` | `privacy.js`, `record_my_consent`, `privacy_requests`, RA 10173 consent UI |
| Staff auth | `AdminLogin.jsx`, `AdminLayout.jsx`, `PinGate.jsx` | `portalRole.js`, `staffIdentity.js` |
| Donations / stock | `DonationsTab.jsx`, `InventoryTab.jsx` | `sync_donation_stock`, `adjust_inventory_stock`, `quantity.js`, `expiry.js`, RA 10173 consent UI |
| Aid assignment | `BeneficiaryRegistryTab.jsx`, `VerifyAssignModal.jsx`, `BatchManagementTab.jsx` | `verify_household`, `aidLimits.js`, `aidStatus.js` |
| Aid release | `ReviewDistributionsTab.jsx`, `QrScanField.jsx` | `release_distribution`, `claimQr.js` |
| Records / reports | `DistributionRecordTab.jsx`, `ReportsTab.jsx`, `ReportGenerator.jsx`, `RisTab.jsx` | `print.js`, `inventoryReturns.js` |
| Messages / news | `AdminMessages.jsx`, `AdminInboxBell.jsx`, `NewsTab.jsx` | `adminInbox.js`, `notifications.js` |
| Archive | `ArchiveTab.jsx` | `delete_archived_record` |
| Offline / PWA | `OfflineStatus.jsx` | `offlineQueue.js`, `vite-plugin-pwa` |

---

## 10. How Claude should use this guide

1. Identify the use case(s) affected by the request.
2. Read the matching screen(s), library, and migration(s).
3. Check the **Rules** of that use case and the **Business invariants**.
4. Keep the change inside the use case's scope - do not add features that are
   listed as out of scope.
5. If the database changes, add a new idempotent migration and state which one
   must be run in Supabase.
6. Run `npm run build` before finishing.
7. Summarize which use case changed, which files changed, and which migration
   must be run.

---

## 11. Coverage checklist (capstone / defense topics)

Status legend: **Covered** = implemented · **Partial** = implemented with a known
gap · **Design** = handled by design, not measured · **Gap** = not implemented.

| Topic | Status | Where handled | Note |
| --- | --- | --- | --- |
| Data privacy, especially blood donors | Partial | UC-A19, `DonationsTab.jsx`, `PrivacyNotice.jsx`, `PrivacySettings.jsx`, `AdminManual.jsx` | Blood/health entries require consent and the Donors report flags them as sensitive. Beneficiary consent at signup is stored; blood-donation consent timestamp and donor-signup consent are not. |
| Admin logs donations offline | Covered | `offlineQueue.js`, `DonationsTab.jsx` | Saved in IndexedDB, uploaded later. |
| Beneficiary registration offline | Gap | `BeneficiaryRegister.jsx` | Signup needs Supabase Auth (internet). |
| Distribution assignment / release offline | Gap | `ReviewDistributionsTab.jsx` | Release requires internet; the queue has a `submitDistribution` helper that the UI does not use yet. |
| Sync after connectivity returns | Covered | `flushQueue`, `OfflineStatus.jsx` | Automatic retry, manual Upload now, idempotent inserts. |
| Peak load in a major disaster | Gap (not measured) | - | No load test or capacity document in the repo. |
| Two donors, same barangay, at once | Design | Postgres rows + triggers | Donations are separate rows; there is nothing to "claim", so no conflict. |
| Two staff assign/release for one household | Covered | `pg_advisory_xact_lock`, `release_distribution` | Per-household lock and conditional update. |
| Donors track their own contribution | Covered | `donations.donor_id`, RLS, `DonorDashboard.jsx` | Each donation is separate; donors see only their own rows. |
| Low-stock alert for admins | Partial | `AdminDashboard.jsx`, `InventoryTab.jsx`, `ReportsTab.jsx` | In-app alerts only (≤ 10, out of stock, expiring); no push/email. |
| Automated reports: daily, weekly, per barangay, per donor | Covered | `ReportsTab.jsx` | On demand; no scheduled or emailed reports. |
| Real-time stock levels | Covered | `sync_donation_stock`, `adjust_inventory_stock`, `useRealtimeTable.js` | Stock updates immediately in the DB and open admin screens refresh live through Supabase Realtime (run `20261214_inventory_realtime.sql`); the 30 s poll stays as fallback. |
| DPA compliance for beneficiaries | Covered (with limits) | `PrivacyNotice.jsx`, `PrivacySettings.jsx`, `PrivacyRequestsCard.jsx`, RLS, portal separation, masked public views, Archive | Consent is captured at signup and stored, with a public notice, data export, and correction/erasure requests reviewed by staff. Retention and breach handling remain MSWDO policy processes. |
| PII: full name, address, contact | Covered (with limits) | `beneficiaries` table | Collected. **DOB is not collected** (family age only) and there is **no e-signature**. |
| Sensitive info not leaked / misused / shared without consent | Partial | RLS, private flags, blood consent, `/privacy` notice | RLS and masked public views protect data; blood/health entries require consent. 4Ps status still has no separate consent step. |
| Beneficiary dies after registration | Covered | `20261203_beneficiary_transfer_deceased.sql` | Mark deceased, blocked from aid, restorable. |
| Beneficiary relocates after registration | Covered | Same migration | Barangay transfer keeps `previous_barangay` and `barangay_changed_at`. |

### 11.1 Offline capability and sync

**Works offline (admin device):**

- Viewing the cached app shell (PWA) and previously cached lists.
- Recording a donation in `DonationsTab` - stored in IndexedDB (`bantayayuda-offline`)
  and uploaded later.

**Does not work offline:**

- Beneficiary registration or login (Supabase Auth needs the network).
- Verifying a household, assigning aid, or releasing a QR.
- Creating a new donation category/item (it is saved to Supabase).
- Fresh reports or inventory reads that are not cached.

**How sync works (`offlineQueue.js`):**

1. Each queued item gets a `qid`, `createdAt`, `attempts`, and a client `rowId`.
2. When the connection returns (or every 30 s, or via **Upload now**),
   `flushQueue()` sends the items in order.
3. Inserts are idempotent: the `rowId` is the row's primary key, and a duplicate
   key (`23505`) is treated as "already uploaded".
4. A network error stops the flush and keeps the item for later. A permanent
   error increments `attempts` and stores `lastError` for the status pill.
5. Cached dropdown lists live in `localStorage` (`ba_cache_*`) and are cleared on
   sign-out.

**Known limits:** the queue is per device; clearing browser data or uninstalling
the PWA loses pending entries. There is no conflict merge because queued items
are inserts only.

### 11.2 Peak load in a major disaster

There is no load test or capacity plan in the repository. Facts that matter:

- The app is a static SPA (Vercel) that talks directly to Supabase; the browser
  does all the heavy reads.
- `ReportsTab` loads every donation, distribution, inventory row, donor, and
  beneficiary into the browser at once.
- Each QR release is a transaction with a per-household advisory lock.
- Many staff devices and households may reconnect at the same time.

Likely pressure points (assessment, not measured): Auth logins, large report
queries, realtime subscriptions, storage uploads, and simultaneous releases.
Recommended before claiming capacity: a load test, indexes on hot columns
(`household_id`, `serial_number`), paginating Reports, and monitoring Supabase.

### 11.3 Conflicts and concurrency

- **Two donors, same barangay:** no conflict exists. Each donation is an
  independent row; the barangay is just a field. Both are recorded.
- **Stock:** `adjust_inventory_stock` does one `UPDATE` per item, so Postgres
  row locks prevent lost updates.
- **Aid assignment vs. release:** both take
  `pg_advisory_xact_lock(hashtextextended(household_id, 0))`, so they cannot race
  past the aid limit.
- **Double release:** `UPDATE ... WHERE id = ... AND released_at IS NULL`; the
  second staff member gets "already released".
- **Batch duplicates:** unique constraints reject the same donation or household
  in two active batches.
- There is no optimistic version column and no offline conflict merge.

### 11.4 Data privacy (RA 10173)

**Personal data the system collects**

| Data | Where |
| --- | --- |
| Full name, username, email | `profiles`, `beneficiaries` |
| Barangay, permanent address, contact number | `beneficiaries` |
| Household size and family members (name, relation, age, sex, occupation) | `beneficiaries` household details |
| 4Ps status | household details |
| Donations and aid records | `donations`, `distributions` |
| Blood/health-related items | `donations` (with the consent box; the consent itself is not stored per donation) |
| Consent timestamp + notice version | `profiles.privacy_consent_at`, `profiles.privacy_consent_version` |

**Not collected:** date of birth (only age for family members), government IDs,
or e-signatures. Printed RIS/report signature lines are signed by hand.

**Safeguards already in place:** Supabase Auth, RLS on every table, portal
separation, masked public views (first initial / first name), admin-only full
names, private-donor option, archive/restore/permanent delete, storage bucket
policies, a public privacy notice (`/privacy`), required consent at beneficiary
sign-up (stored with version), a data-copy download, and privacy requests that
staff resolve.

**DPA status:**

1. ✅ Privacy notice and consent at beneficiary registration. ⚠️ Donor
   registration still has no consent step.
2. ⚠️ Consent (who, when, version) is stored for beneficiary sign-up. Blood
   donation consent is still only a staff attestation.
3. ✅ Data subjects can download their data and request access, correction, or
   erasure (Settings → Privacy; staff resolve requests in the Individual aid
   privacy card).
4. ⚠️ Archive/restore/permanent delete covers retention in practice, but a
   written retention schedule and an admin access audit trail are still missing.
5. ⚠️ Breach reporting is described in the privacy notice; a formal
   breach-response procedure and a named Data Protection Officer are still
   needed.

### 11.5 Beneficiary death or relocation

- **Death:** staff tap **Mark deceased** with an optional note
  (`deceased_at`, `status_note`). The household stays visible with a Deceased
  badge, cannot receive new aid, and can be restored if it was a mistake.
- **Relocation:** changing the barangay keeps the old one in
  `previous_barangay` and stamps `barangay_changed_at`, so Reports shows the
  transfer instead of silently losing the history.
- **Removal:** **Archive** hides the household from active lists and batches;
  it may return distribution stock to inventory. It can be restored from the
  Archive page.

