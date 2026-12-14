# BantayAyuda - Use Case Guide

> Companion to `docs/SYSTEM_ARCHITECTURE.md`. This guide lists **what the system
> can do, who does it, and how the functions connect**. The architecture guide
> describes how the code is built.

## 1. Purpose and scope

BantayAyuda is a relief-goods and aid-distribution tracking PWA for the MSWDO of
Manolo Fortich, Bukidnon (22 barangays).

This document covers:

- Every actor that interacts with the system
- Every user-facing function (use case), with its goal, flow, exceptions, and result
- The connections between use cases, especially the shared messaging and
  notification module
- Business rules that no change may break
- Out-of-scope behaviour, so no one invents features

It is **not** a UI specification. Labels and layouts may change; the flows and
rules below are the contract.

It is also **not** an infrastructure document. Deployment, hosting, service
workers, database internals, and migration history belong in
`docs/SYSTEM_ARCHITECTURE.md` and are not use cases.

---

## 2. Actors

The four people actors below appear in the use case diagrams. Supabase is the
supporting system in the context diagram and is not a user actor.

| Actor | Type | Description |
| --- | --- | --- |
| **Public visitor** | Primary | Anyone on the landing page. No account. Sees only confirmed, public, non-archived donations and barangay coverage. |
| **Donor** | Primary | Registered account with `profiles.role = 'donor'`. Can see their donations, distribution status, news, notifications, and leave notes for the MSWDO. |
| **Household head / beneficiary** | Primary | Registered account with `profiles.role = 'beneficiary'` linked to one `beneficiaries` row. Receives aid, shows a QR code, and can message the MSWDO. |
| **MSWDO staff / admin** | Primary | Account with `profiles.role = 'admin'`. Records donations, verifies households, assigns/releases aid, manages stock, reports, news, messages, and archives. |
| **Supabase** | Supporting system | Auth (email/password), PostgreSQL + Row Level Security, Storage (`avatars`, `news`), Realtime. Not a user; it has no use cases of its own. |

The PWA service worker and Vercel/static hosting are part of how the app runs.
They are described in the architecture guide, not here.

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
  PV[Public visitor] -->|browse, read notice| SYS
  D[Donor] -->|register, view, message| SYS
  H[Household / beneficiary] -->|register, view QR, message| SYS
  S[MSWDO staff / admin] -->|manage, reply| SYS
  SYS[BantayAyuda PWA] -->|auth, data, storage, realtime| SB[(Supabase)]
```

---

## 4. Use case map

The map shows the functions and the connections between them. The shared
messaging module sits in the middle because the donor dashboard, the household
dashboard, and the admin Messages page all use it.

```mermaid
flowchart TB
  PV([Public visitor])
  DN([Donor])
  HH([Household / beneficiary])
  AD([MSWDO staff / admin])

  subgraph Access[1. Access and accounts]
    P1[UC-P01 Browse public dashboard]
    P2[UC-P02 Choose a portal]
    P3[UC-P03 Read the privacy notice]
    D1[UC-D01 Register or sign in as donor]
    D2[UC-D02 View donor dashboard]
    D5[UC-D05 Reset or change a password]
    H1[UC-H01 Register household]
    H2[UC-H02 Complete household details]
    H6[UC-H06 Manage privacy settings and requests]
    A1[UC-A01 Staff sign in and PIN lock]
  end

  subgraph Aid[2. Aid lifecycle]
    A3[UC-A03 Record, correct or archive a donation]
    A11[UC-A11 Manage inventory]
    A4[UC-A04 Verify household]
    A5[UC-A05 Assign aid individually]
    A6[UC-A06 Plan batch distribution]
    H3[UC-H03 View aid and QR]
    A7[UC-A07 Release aid by QR]
    A8[UC-A08 Decline assigned aid]
    A9[UC-A09 Configure aid limits]
    A10[UC-A10 Review distribution record]
    A12[UC-A12 Reports, RIS and report generator]
    D3[UC-D03 Track distribution status]
    H4[UC-H04 View aid history]
  end

  subgraph Shared[3. One shared module: messages and notifications]
    M1[UC-M01 Send, receive and reply to messages]
    M2[UC-M02 See notifications in the bell]
  end

  subgraph Admin[4. Other staff functions]
    A2[UC-A02 Overview dashboard]
    A14[UC-A14 Publish news]
    A15[UC-A15 Archive, restore or delete forever]
    A16[UC-A16 Manage donor registry]
    A17[UC-A17 Transfer, mark deceased or archive a household]
    A18[UC-A18 Manage staff profile]
    A19[UC-A19 Handle sensitive personal data]
    A20[UC-A20 Read the user manual]
  end

  PV --> P1 & P2 & P3
  DN --> D1 & D2 & D3 & D5 & M1 & M2
  HH --> H1 & H2 & H3 & H4 & H6 & M1 & M2
  AD --> A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 & A9 & A10 & A11 & A12 & A14 & A15 & A16 & A17 & A18 & A19 & A20 & M1 & M2

  A3 --> A11
  A4 --> A5 & A6
  A5 --> H3
  A6 --> H3
  H3 --> A7
  A7 --> A10 & D3 & H4
  A8 --> A9
  A9 --> A5 & A7
  A10 --> A12
  A15 --> A3 & A10 & A16 & A17
  A16 --> D1
  A17 --> A4
  A14 --> D2
  M1 --> M2
  H6 --> A19
  A19 --> A15
```

**Reading the connections**

- A donation recorded by staff (UC-A03) becomes inventory (UC-A11).
- Verifying a household (UC-A04) unlocks individual or batch aid assignment
  (UC-A05, UC-A06).
- Assignment puts a QR on the household dashboard (UC-H03).
- Releasing that QR (UC-A07) feeds the distribution record (UC-A10), the donor
  status (UC-D03), and the household history (UC-H04).
- Messaging (UC-M01) always produces a notification (UC-M02) for the other side.
- A privacy request from a household (UC-H06) is reviewed by staff (UC-A19) and
  carried out through Archive (UC-A15).

### 4.1 Use case relationships

| Base use case | Relationship | Related use case | Why |
| --- | --- | --- | --- |
| UC-A05 Assign aid individually | `<<include>>` | UC-A04 Verify household | An unverified household is verified during the flow. |
| UC-A06 Plan batch distribution | `<<include>>` | UC-A04 Verify household | Unverified households in the batch are verified automatically. |
| UC-A07 Release aid by QR | `<<include>>` | Aid-limit guard (section 8) | The database rejects an over-limit release. |
| UC-A05 Assign aid individually | `<<include>>` | Aid-limit guard (section 8) | The database rejects an over-limit assignment. |
| UC-M01 Messaging | `<<include>>` | UC-M02 Notifications | A reply, or a new staff message, creates a bell notification. |
| UC-H03 View aid and QR | `<<include>>` | UC-M02 Notifications | Assignment notifies the household. |
| UC-H06 Privacy requests | `<<extend>>` | UC-A19 Sensitive data | Staff resolve requests only when one is filed. |
| UC-A19 Sensitive data | `<<extend>>` | UC-A15 Archive | Erasure is carried out through archive/delete forever. |
| UC-D03 Track distribution status | `<<extend>>` | UC-A07 Release aid by QR | Status changes when aid is released. |

---

## 5. Use case catalog

### 5.1 Access and accounts

| ID | Function | Actor(s) | Entry point | Priority |
| --- | --- | --- | --- | --- |
| UC-P01 | Browse public dashboard | Public visitor | `/` | High |
| UC-P02 | Choose a portal | Public visitor | `/` | High |
| UC-P03 | Read the privacy notice | Anyone | `/privacy` | Medium |
| UC-D01 | Register or sign in as donor | Donor | `/donor/login` | High |
| UC-D02 | View donor dashboard | Donor | `/donor/dashboard` | High |
| UC-D03 | Track distribution status | Donor / public | `/donor/status` | Medium |
| UC-D05 | Reset or change a password | Donor / household | `/reset-password?role=…`, Settings · Security | Medium |
| UC-H01 | Register household | Household | `/beneficiary/register` | High |
| UC-H02 | Complete household details | Household | `/beneficiary/dashboard` → Settings · Profile | High |
| UC-H03 | View aid and QR | Household | `/beneficiary/dashboard` → My aid & QR | High |
| UC-H04 | View aid history | Household | `/beneficiary/history` | Medium |
| UC-H06 | Manage privacy settings and requests | Household | Settings · Privacy | High |
| UC-A01 | Staff sign in and PIN lock | Staff | `/admin/login`, `PinGate` | High |

### 5.2 Aid lifecycle

| ID | Function | Actor(s) | Entry point | Priority |
| --- | --- | --- | --- | --- |
| UC-A03 | Record, correct or archive a donation | Staff | `/admin/donations`, `/admin/inventory` | High |
| UC-A04 | Verify household | Staff | `/admin/batches/individual` | High |
| UC-A05 | Assign aid individually | Staff | Individual aid → Verify & assign | High |
| UC-A06 | Plan batch distribution | Staff | `/admin/batches` | High |
| UC-A07 | Release aid by QR | Staff | `/admin/distribution` | High |
| UC-A08 | Decline assigned aid | Staff | Release aid review | Medium |
| UC-A09 | Configure aid limits | Staff | `/admin/aid-limits` | Medium |
| UC-A10 | Review distribution record | Staff | `/admin/distribution-record` | High |
| UC-A11 | Manage inventory | Staff | `/admin/inventory` | High |
| UC-A12 | Reports, RIS and report generator | Staff | `/admin/reports`, `/admin/ris`, `/admin/report-generator` | Medium |

### 5.3 Shared module (all three account roles)

| ID | Function | Actor(s) | Entry point | Priority |
| --- | --- | --- | --- | --- |
| UC-M01 | Send, receive and reply to messages | Donor, Household, Staff | Donor note panel, Household message panel, `/admin/messages` | High |
| UC-M02 | See notifications in the bell | Donor, Household, Staff | `NotificationBell`, `AdminInboxBell` | Medium |

**UC-M01 is one use case, not three.** The bell is one module with one
conversation model and three entry points (donor, household, admin). The old
per-portal wording ("comment on a donation", "message the MSWDO", "reply to
messages") describes the same function from three sides and is merged here.

### 5.4 Other staff functions

| ID | Function | Actor(s) | Entry point | Priority |
| --- | --- | --- | --- | --- |
| UC-A02 | Overview dashboard | Staff | `/admin/dashboard` | Medium |
| UC-A14 | Publish news | Staff | `/admin/news` | Low |
| UC-A15 | Archive, restore or delete forever | Staff | `/admin/archive` | High |
| UC-A16 | Manage donor registry | Staff | Reports → Donor registry | Medium |
| UC-A17 | Transfer, mark deceased or archive household | Staff | Beneficiary registry | Medium |
| UC-A18 | Manage staff profile | Staff | `/admin/staff-profile` | Low |
| UC-A19 | Handle sensitive personal data (RA 10173) | Beneficiary, donor, Staff | Privacy screens, donation form, privacy card | High |
| UC-A20 | Read the user manual | Staff | `/admin/manual` | Low |

---

## 6. Detailed use cases

### UC-P01 - Browse public dashboard

- **Actor:** Public visitor. **Screens:** `/` (`LandingPage.jsx`).
- **Goal:** Understand the programme and see recent public donations.
- **Preconditions:** None.
- **Main flow:**
  1. Visitor opens `/`.
  2. System shows role entry points, programme information, and the public
     feed/map.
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

### UC-P03 - Read the privacy notice

- **Actor:** Anyone. **Screens:** `/privacy` (`PrivacyNotice.jsx`).
- **Goal:** Know what personal data is collected, why, how it is protected, how
  long it is kept, and what rights the person has.
- **Main flow:** Visitor or account holder opens `/privacy` and reads the notice.
- **Rules:** The notice is public and needs no account. Consent from an account is
  recorded separately (UC-A19).

---

### UC-D01 - Register or sign in as donor

- **Actor:** Donor. **Screens:** `/donor/login` (`DonorLogin.jsx`).
- **Goal:** Create or open a donor account.
- **Preconditions:** None for registration.
- **Main flow (register):**
  1. Donor switches to Register.
  2. Enters full name, username, barangay, email, password, and confirmation;
     optionally picks a preset avatar or uploads one.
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
- **Goal:** See own donations, their distribution status, news, notifications, and
  notes.
- **Preconditions:** Signed in as donor.
- **Main flow:**
  1. System loads the donor's profile, donations, stock hints, news, flags, and
     notifications.
  2. Donor sees each donation and whether it was distributed.
  3. Donor sees the news carousel (one frame per photo, looping).
  4. Donor can open distribution status, the note thread per donation, and the
     notification bell.
  5. Donor can edit profile, avatar, theme, and password in Settings.
- **Postconditions:** Read-only; profile and theme preferences may be saved.
- **Rules:** RLS restricts rows to the donor's own data. The household name in
  distribution results is first-name only (`donor_donation_distribution`).

### UC-D03 - Track distribution status

- **Actor:** Donor (public route). **Screens:** `/donor/status`
  (`DistributionStatus.jsx`).
- **Goal:** Check the status of a donation by its reference.
- **Main flow:** Donor enters/opens the reference → system returns the
  distribution state.
- **Rules:** Never expose household full names or contact details.

### UC-D05 - Reset or change a password

- **Actor:** Donor or household. **Screens:** `DonorLogin.jsx`,
  `BeneficiaryLogin.jsx` → `/reset-password` (`ResetPassword.jsx`), Settings →
  Security (`PasswordSecurityCard.jsx`).
- **Goal:** Get back into the account, or replace a known password.
- **Main flow (forgotten password):**
  1. Sign-in screen → **Forgot password?**
  2. Enters the account email; Supabase sends a recovery link.
  3. Link opens `/reset-password?role=donor` or `?role=beneficiary`.
  4. Enters and confirms a new strong password.
  5. Signs in again with the new password.
- **Main flow (change password):** Signed in → Settings → Security → enter the
  current and new password → save.
- **Alternate flows:** Unknown email → no account is revealed. Expired link →
  request a new one. Weak password → blocked by the strength checklist.
- **Rules:** This route is for the donor and household portals. Staff PIN
  recovery is not done here (see UC-A01).

---

### UC-H01 - Register household

- **Actor:** Household. **Screens:** `/beneficiary/register`
  (`BeneficiaryRegister.jsx`).
- **Goal:** Create a beneficiary account and household registry row.
- **Main flow:**
  1. Household enters name, username, email, password, barangay, and initial
     household details, and accepts the Data Privacy Notice.
  2. `auth.signUp` creates the account; `handle_new_user` creates `profiles`
     with `role = 'beneficiary'`.
  3. System inserts one `beneficiaries` row linked to the user id.
- **Alternate flows:** Duplicate username/email → error. Donor/admin account
  trying to create a household → blocked by RLS.
- **Postconditions:** Unverified household in the registry.
- **Rules:** One account = one household row. Beneficiaries maintain details
  only; they never pick items or file claims (staff assign aid).

### UC-H02 - Complete household details

- **Actor:** Household. **Screens:** `/beneficiary/dashboard` → Settings · Profile.
- **Goal:** Give staff accurate verification data.
- **Main flow:**
  1. Household fills head's full name, barangay, address, contact number, 4Ps
     status, and family members (name, relation, age, sex).
  2. Member count becomes `beneficiaries.household_size`.
  3. Save updates the existing row (not a new one).
- **Postconditions:** Registry shows the latest details to staff.
- **Rules:** Only the owning household may update its row; staff read it.

### UC-H03 - View aid and QR

- **Actor:** Household. **Screens:** Beneficiary dashboard → My aid & QR
  (`BeneficiaryClaimForm.jsx`, `ClaimQr.jsx`).
- **Goal:** Know what aid is ready and present the claim QR.
- **Main flow:**
  1. Staff assigns aid → a `distributions` row with `serial_number`.
  2. Dashboard refreshes in realtime (and the bell shows the assignment).
  3. Household sees item, quantity, status, the QR and the readable code. QR
     payload is `BANTAYAYUDA-CLAIM:<serial_number>`.
  4. Household shows the QR to staff, who releases it.
- **Alternate flows:** Aid declined → disappears from the dashboard and moves to
  Archive. Aid released → shown as received, no QR. Household details missing →
  panel asks them to complete the profile first.
- **Rules:** The household cannot release its own aid; only staff can. The
  household does not choose items or submit a claim.

### UC-H04 - View aid history

- **Actor:** Household. **Screens:** `/beneficiary/history` (`AidHistory.jsx`).
- **Goal:** See past and current aid records.
- **Main flow:** List assigned/released/archived aid with dates and status.

### UC-H06 - Manage privacy settings and requests

- **Actor:** Household. **Screens:** Settings · Privacy (`PrivacySettings.jsx`),
  `/privacy`.
- **Goal:** Exercise data-subject rights under RA 10173.
- **Main flow:**
  1. Household reads the current notice and accepts it if needed
     (`record_my_consent` RPC).
  2. Household can download their data as JSON.
  3. Household can file a `privacy_requests` row: correction, erasure, access,
     objection, or portability.
  4. Staff review and resolve/reject the request with a note.
- **Postconditions:** Consent timestamp/version or a privacy request is stored.
- **Rules:** Erasure is carried out through Archive/delete forever, never by the
  household directly.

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
  4. Inbox bell for unanswered messages (`AdminInboxBell`).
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
  3. Enter donor (or Anonymous), quantity, unit, barangay, recorder, and the
     date the donation was given. The expiry field appears only for items that
     can expire (food, medicine, hygiene, blood); equipment, clothing, and
     shelter items hide it.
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
  (appendix 11.2). Invalid quantity (zero/negative/fraction) → ignored by
  `positive_whole_qty`.
- **Postconditions:** `donations` and `inventory` agree.
- **Rules:** Stock moves **only** through donations (confirmed insert,
  correction, archive/delete). Claims and releases never change stock. Blood or
  health-related items require the donor's explicit consent (RA 10173) before
  the form can be submitted; never put medical details in public fields. The
  unit must match the item: housing items suggest `house`, and an impossible
  pair (for example House with `mL`) is blocked instead of confirmed. Discrete
  items cannot use weight/volume/length units; measured items may still be
  packed in count units (rice in sacks).

### UC-A04 - Verify household

- **Actor:** Staff. **Screens:** `/admin/batches/individual`
  (`BeneficiaryRegistryTab.jsx`).
- **Goal:** Confirm a registered household before giving aid.
- **Main flow:**
  1. Staff open a household from the registry.
  2. Staff check details and tap Verify.
  3. `verify_household` RPC marks it verified and pushes a notification.
- **Postconditions:** Household is eligible for aid assignment.
- **Rules:** Verification requires internet. The household barangay must be one
  of the 22 barangays of Manolo Fortich; `verify_household` rejects anything
  else. Staff see last-seen/activity (admin-only), never email/phone in that
  view.

### UC-A05 - Assign aid individually

- **Actor:** Staff. **Screens:** Individual aid → Verify & assign
  (`VerifyAssignModal.jsx`).
- **Goal:** Give one household (or walk-in) a QR for an item.
- **Preconditions:** Household verified (or auto-verified during the flow).
- **Main flow:**
  1. Choose household, item, quantity, and donation source.
  2. Aid-limit check runs (section 8).
  3. System creates a `distributions` row: `serial_number`, status
     `confirmed`, `assigned_by`.
  4. QR appears in the household's **My aid & QR** immediately, and the
     household gets a notification.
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
  rejected (section 8). Quantity exceeds donation/inventory → blocked.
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
  as received; donor status and household history update.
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
  distributed** totals quantity per item/unit. Filter → print.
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
  - Tabs: Charts & insights, Summary, Stock status, Beneficiaries,
    Barangay summary, Donors, Donor registry.
  - **Summary:** totals (donations, items, aid assigned, aid released,
    households served, donors) and a grouped bar chart. Toggle **Days**,
    **Weeks**, **Months**, or **Years**; Previous / Next / Latest move the
    window. Per-barangay and per-donor activity are shown as ranked bars, and
    households served as a list. It ignores the date filter above.
  - Beneficiaries: all registered households (including "No aid yet"),
    claimed vs unclaimed counts, walk-in records.
  - Barangay summary: donations from + aid given to each barangay in range.
  - Donors: each registered donor's donations grouped by item (all time).
  - **Download CSV** exports the open tab: beneficiaries, barangays, donors,
    stock, registry, summary, or the donations behind the charts.
  - Print report prints the formal report document (filtered donations,
    distributions, inventory, beneficiaries, and date range). When the Summary
    tab is open, the graphical summary is printed before it.
  - RIS: create, issue, track Requisition and Issue Slips.
  - Report generator: editable accomplishment report for print/PDF.
- **Rules:** Staff reports keep full names (official use); public/donor views do
  not. There is no scheduled or emailed report - everything is generated on
  demand. CSV is plain text meant for Excel / Google Sheets; it is not a
  readable document when opened in Notepad or a code editor.

---

### UC-M01 - Send, receive, and reply to messages (one shared module)

- **Actors:** Donor, Household/beneficiary, MSWDO staff/admin.
- **Screens / entry points (one module, three sides):**
  - **Donor:** note form on each donation card in History (`FlagForm`), the
    MSWDO reply shown under the note, and `NotificationBell` in the header.
  - **Household:** **Message the MSWDO** panel on the beneficiary dashboard
    (`BeneficiaryCommentForm`), the reply shown under each message, and
    `NotificationBell`.
  - **Staff:** `/admin/messages` (`AdminMessages.jsx`) and the
    `AdminInboxBell` in the page header.
- **Goal:** Keep one conversation between the MSWDO and each donor or
  household, whichever side starts it.
- **Trigger:** A person has a question or a correction, or staff needs to
  contact a person.
- **Main flow A - person writes, MSWDO replies:**
  1. Donor or household writes a message (max 500 characters).
  2. System inserts a `donation_flags` row with `donor_id` or
     `beneficiary_id`, `kind`, and `message` (a donor note also stores
     `donation_id`).
  3. The admin inbox bell and Messages page update in realtime.
  4. Staff open the conversation and write a reply.
  5. Reply is saved to `donation_flags.admin_reply` + `replied_at`.
  6. Trigger `notify_comment_reply` writes a `notifications` row
     (`admin_reply`) with a link to the donor or household dashboard.
  7. The person sees the reply under their message and in the bell.
- **Main flow B - MSWDO writes first:**
  1. Staff pick a donor or household in Messages.
  2. If there is an unreplied comment, the text is saved as its reply.
     Otherwise `admin_send_message(recipient, body, title)` writes an
     `admin_message` notification with a link to that person's dashboard.
  3. The person sees it in the bell.
- **Alternate flows:**
  - Empty message → send button disabled.
  - Over 500 characters → blocked by the field.
  - Archived comment → hidden from the inbox and the conversation.
  - Admin sends to another admin → ignored by `admin_send_message` (only donor
    and household recipients are allowed).
  - `admin_send_message` missing in the database → the page says which
    migration to run (`20261208_admin_inbox.sql`).
- **Postconditions:** One thread per person; both sides see the latest state.
- **Rules:**
  - **The bell is one module, not one use case per portal.** The donor and
    household portals share `NotificationBell`; the admin portal uses
    `AdminInboxBell` plus the `AdminMessages` page.
  - A person can read only their own messages (RLS on `donation_flags` and
    `notifications`).
  - Only staff can read all threads and reply.
  - A reply notifies the owner once, and only when the reply text changes.
  - Messages are short text; there are no attachments.
  - Messages are not deleted by the sender; staff or Archive handle cleanup.

### UC-M02 - See notifications in the bell

- **Actors:** Donor, Household, Staff.
- **Screens:** `NotificationBell.jsx` (donor and household, header and phone
  nav), `AdminInboxBell.jsx` (admin header), `notifications.js`.
- **Goal:** Notice aid, donation, and message events without reloading.
- **Main flow:**
  1. Bell loads the signed-in user's `notifications` rows.
  2. A Supabase Realtime insert adds a new row immediately.
  3. Unread count is shown as a badge (9+ above nine).
  4. Tapping a row marks it read and follows its `link`.
  5. **Mark all read** clears the badge.
- **Notification types:** `household_verified`, `aid_assigned`,
  `batch_assigned`, `donation_recorded`, `donation_distributed`,
  `admin_message`, `admin_reply`, `new_comment`.
- **Rules:** Notifications are per user and cascade on account deletion. The
  admin bell is a count of comments waiting for a reply, not a copy of the
  donor bell. Realtime is a convenience; RLS still decides what is visible.

---

### UC-A14 - Publish news

- **Actor:** Staff. **Screens:** `/admin/news` (`NewsTab.jsx`).
- **Goal:** Inform donors and the public.
- **Main flow:** Create post (title, body, one or many photos uploaded to the
  `news` bucket) → publish → shows in donor dashboard and admin overview
  through `NewsCarousel`.
- **Rules:** Only admins write to the `news` bucket.

### UC-A15 - Archive, restore, or delete forever

- **Actor:** Staff. **Screens:** `/admin/archive` (`ArchiveTab.jsx`).
- **Goal:** Remove records without losing history, and purge when intended.
- **Main flow:**
  1. Lists archived donations, distributions, beneficiaries, comments, and
     donors.
  2. **Restore** clears the archive fields and re-runs stock sync where
     relevant.
  3. **Delete forever** calls `delete_archived_record(kind, id)`.
- **Postconditions:** Restored records return to live lists; deleted records are
  gone permanently.
- **Rules:** Permanent deletion is irreversible and must be confirmed. Archiving
  a confirmed donation removes its stock. Comments in Archive are donor and
  household messages that were already addressed.

### UC-A16 - Manage donor registry

- **Actor:** Staff. **Screens:** Reports → Donor registry (`DonorRegistry.jsx`,
  `PrivateDonorList.jsx`).
- **Goal:** Keep donor accounts and privacy settings tidy.
- **Main flow:** View donors; enable a private donation for the aid-source
  picker (shows first initial only); archive a donor (`profiles.archived_at`);
  restore; delete forever (`admin_delete_donor` → removes login, keeps donations
  with `donor_id = null`).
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
  A transfer can only target one of the 22 barangays of Manolo Fortich (the
  registry uses a fixed list), and a household outside the municipality cannot
  be verified, assigned aid, or released aid. If a household's barangay is
  outside the 22 (for example, a transfer to Cagayan de Oro), it is
  automatically unverified. Moving the household back to an official barangay
  restores verification automatically when staff make the transfer.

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
  3. Anyone can read the full notice at `/privacy`.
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

### UC-A20 - Read the user manual

- **Actor:** Staff. **Screens:** `/admin/manual` (`AdminManual.jsx`).
- **Goal:** Learn a workflow without asking another staff member.
- **Main flow:** Open the manual → search or expand a section → read steps,
  tips, and warnings → optionally print all sections.
- **Rules:** The manual is guidance only; it does not change data.

---

## 7. Shared modules and connections

### 7.1 Messages - one module, three portals

```mermaid
sequenceDiagram
  actor D as Donor
  actor H as Household
  actor S as MSWDO staff
  participant UI as Portal dashboard
  participant DB as donation_flags
  participant NT as notifications

  D->>UI: Leave a note on a donation
  UI->>DB: insert (donor_id, donation_id, kind=donor, message)
  H->>UI: Message the MSWDO
  UI->>DB: insert (beneficiary_id, kind=beneficiary, message)
  DB-->>S: Admin inbox bell / Messages page (realtime)
  S->>DB: update admin_reply, replied_at
  DB->>NT: notify_comment_reply trigger
  NT-->>D: admin_reply notification → /donor/dashboard
  NT-->>H: admin_reply notification → /beneficiary/dashboard
  S->>NT: admin_send_message (no open comment)
  NT-->>D: admin_message notification
  NT-->>H: admin_message notification
```

- There is **one** conversation model: `donation_flags` for messages that start
  from a person, `notifications` for staff-initiated messages and replies.
- The bell is the same function in every portal; only the component and the
  entry point differ by role.
- A reply to an existing note stays in the dashboard thread. A brand-new staff
  message appears in the bell only, because there is no note to attach it to.

### 7.2 Notifications

- Written by `push_notification` from database triggers (verification,
  assignment, batch, donation distributed, comment reply) and by
  `admin_send_message`.
- Read by `NotificationBell` (donor, household) and by the admin inbox bell for
  waiting comments.
- A row has a type, title, body, optional link, and `read_at`.

### 7.3 Aid lifecycle chain

```
Donation recorded (A03)
  → Inventory updated (A11)
  → Household verified (A04)
  → Aid assigned individually or by batch (A05 / A06)
  → Household sees QR (H03)
  → Staff releases by QR (A07)
  → Distribution record (A10) + donor status (D03) + household history (H04)
```

This chain is why assignment must never touch stock and release must never touch
stock: the donation already moved the stock once.

### 7.4 News

`NewsTab` (admin) → `news` bucket + `news` table → `NewsCarousel` in the donor
dashboard and admin overview. No other portal shows news.

### 7.5 Privacy

`/privacy` notice → consent at beneficiary signup or in Settings → data download
or `privacy_requests` → staff privacy card → resolve, or erase through Archive.

---

## 8. Business invariants (must never break)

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
12. **Messages stay private to their owner** - a donor or household sees only
    their own thread; only staff see all threads. A reply notifies the owner
    once.

---

## 9. Out of scope / non-goals

- Beneficiaries choosing items or submitting claims (staff assign aid; the
  household panel only shows the assigned QR).
- A custom backend server (the browser talks directly to Supabase).
- Donor self-service account deletion (admin-driven).
- Editing old migrations (always add a new idempotent migration).
- Editing `dist/` by hand (build output).
- Storing the service-role key in the frontend.
- Scheduled or emailed reports (no server; reports are generated on demand).
- Storing a consent timestamp for blood donations (no schema change yet).
- Message attachments, message editing, or self-deletion by the sender.
- Separate bells or separate message use cases per portal - it is one module.

---

## 10. Use case → code map

| Area | Screens | Libraries / database |
| --- | --- | --- |
| Public | `LandingPage.jsx`, `PrivacyNotice.jsx` | public RPC/view, `BarangayMap.jsx` |
| Donor | `DonorLogin.jsx`, `DonorDashboard.jsx`, `DistributionStatus.jsx`, `ResetPassword.jsx` | `donorDisplay.js`, `donor_donation_distribution` |
| Household | `BeneficiaryLogin.jsx`, `BeneficiaryRegister.jsx`, `BeneficiaryDashboard.jsx`, `AidHistory.jsx` | `familyOptions.js`, `claimQr.js`, `ClaimQr.jsx`, `BeneficiaryClaimForm.jsx` |
| Data privacy | `BeneficiaryRegister.jsx`, `PrivacyNotice.jsx`, `PrivacySettings.jsx`, `PrivacyRequestsCard.jsx` | `privacy.js`, `record_my_consent`, `privacy_requests`, RA 10173 consent UI |
| Staff auth | `AdminLogin.jsx`, `AdminLayout.jsx`, `PinGate.jsx` | `portalRole.js`, `staffIdentity.js` |
| Donations / stock | `DonationsTab.jsx`, `InventoryTab.jsx` | `sync_donation_stock`, `adjust_inventory_stock`, `quantity.js`, `expiry.js`, RA 10173 consent UI |
| Aid assignment | `BeneficiaryRegistryTab.jsx`, `VerifyAssignModal.jsx`, `BatchManagementTab.jsx` | `verify_household`, `aidLimits.js`, `aidStatus.js` |
| Aid release | `ReviewDistributionsTab.jsx`, `QrScanField.jsx` | `release_distribution`, `claimQr.js` |
| Records / reports | `DistributionRecordTab.jsx`, `ReportsTab.jsx`, `ReportGenerator.jsx`, `RisTab.jsx` | `print.js`, `inventoryReturns.js` |
| **Messages / notifications** | `AdminMessages.jsx`, `AdminInboxBell.jsx`, `NotificationBell.jsx`, donor and household message panels | `adminInbox.js`, `notifications.js`, `donation_flags`, `notifications`, `admin_send_message`, `notify_comment_reply` |
| News | `NewsTab.jsx`, `NewsCarousel.jsx` | `news` table and bucket |
| Archive | `ArchiveTab.jsx` | `delete_archived_record` |
| Manual | `AdminManual.jsx` | static guide content |
| Offline / PWA | `OfflineStatus.jsx` | `offlineQueue.js`, `vite-plugin-pwa` |

`PortalInboxBell.jsx` is an older chat-style bell variant that is not mounted in
any route. The live module is `NotificationBell` (donor and household) plus
`AdminInboxBell` and `AdminMessages` (staff).

---

## 11. Appendices

### 11.1 Coverage checklist (capstone / defense topics)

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
| Messages connected across donor, household, admin | Covered | UC-M01, UC-M02, `donation_flags`, `notifications`, `admin_send_message`, `notify_comment_reply` | One module; the bell is shared by role, not duplicated per portal. |

### 11.2 Offline capability and sync

**Works offline (admin device):**

- Viewing the cached app shell (PWA) and previously cached lists.
- Recording a donation in `DonationsTab` - stored in IndexedDB
  (`bantayayuda-offline`) and uploaded later.

**Does not work offline:**

- Beneficiary registration or login (Supabase Auth needs the network).
- Verifying a household, assigning aid, or releasing a QR.
- Creating a new donation category/item (it is saved to Supabase).
- Fresh reports or inventory reads that are not cached.
- Sending or reading messages in realtime (the cached list may still show).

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

### 11.3 Peak load in a major disaster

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

### 11.4 Conflicts and concurrency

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
- **Messages:** each note is its own row; a reply updates that row. Realtime and
  reloads show the newest text. There is no optimistic version column.
- There is no offline conflict merge.

### 11.5 Data privacy (RA 10173)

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
| Messages and replies | `donation_flags`, `notifications` |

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

### 11.6 Beneficiary death or relocation

- **Death:** staff tap **Mark deceased** with an optional note
  (`deceased_at`, `status_note`). The household stays visible with a Deceased
  badge, cannot receive new aid, and can be restored if it was a mistake.
- **Relocation:** changing the barangay keeps the old one in
  `previous_barangay` and stamps `barangay_changed_at`, so Reports shows the
  transfer instead of silently losing the history.
- **Removal:** **Archive** hides the household from active lists and batches;
  it may return distribution stock to inventory. It can be restored from the
  Archive page.

---

## 12. Maintaining this guide

1. Add a function only when a screen or library actually provides it.
2. Put shared behaviour (bell, messages, notifications, privacy) in one use
   case, and list the portals as entry points - never one use case per portal.
3. Draw the connection in section 4 when one use case feeds another.
4. If the database changes, add a new idempotent migration and name it in the
   code map.
5. Run `npm run build` before finishing a code change.
6. Update the coverage checklist only with measured evidence.
