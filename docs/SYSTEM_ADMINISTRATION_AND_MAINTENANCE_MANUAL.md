# BantayAyuda

## System Administration and Maintenance Manual

**Capstone Project:** BantayAyuda - Relief Goods and Distribution Tracking System for the MSWDO of Manolo Fortich, Bukidnon

**Prepared by:** Larana Group

**Document version:** 1.0

**Date:** December 2026

---

## Document Control

| Item | Detail |
| --- | --- |
| Document title | System Administration and Maintenance Manual |
| System name | BantayAyuda |
| System type | Progressive Web Application (PWA) |
| Owner | Municipal Social Welfare and Development Office (MSWDO), Manolo Fortich, Bukidnon |
| Prepared by | Larana Group |
| Intended readers | Future system administrators, MSWDO IT personnel, developers maintaining the system |
| Version | 1.0 |
| Status | For final project submission |
| Classification | Internal - contains no credentials or personal data |

### Revision History

| Version | Date | Author | Description |
| --- | --- | --- | --- |
| 0.1 | December 2026 | Larana Group | Initial outline based on the capstone system |
| 1.0 | December 2026 | Larana Group | Complete manual: overview, installation, administration, maintenance, backup, troubleshooting |

### Procedure Status Legend

Every procedure in this manual is tagged so that the reader knows what has been verified and what is still a proposal.

| Tag | Meaning |
| --- | --- |
| **[Verified]** | Implemented in the system and checked against the actual repository configuration. |
| **[Proposed]** | Recommended procedure that the group has **not yet executed or tested** end to end. It must be tested by the administrator before it is relied upon. |
| **[Screenshot]** | A figure placeholder. The screenshot must be captured from the running system before final submission. |

> **Note on confidentiality.** This manual deliberately contains no passwords, API keys, database connection strings, or the MSWDO staff registration code. Values are written as placeholders such as `<VITE_SUPABASE_URL>`.

---

## Table of Contents

1. [System Overview and Requirements](#1-system-overview-and-requirements)
2. [System Installation and Configuration](#2-system-installation-and-configuration)
3. [System Administration and Security](#3-system-administration-and-security)
4. [System Maintenance](#4-system-maintenance)
5. [Backup and Recovery](#5-backup-and-recovery)
6. [Troubleshooting Guide](#6-troubleshooting-guide)
7. [References](#7-references)
- [Appendix A - Route Map](#appendix-a---route-map)
- [Appendix B - Database Migration Register](#appendix-b---database-migration-register)
- [Appendix C - Glossary](#appendix-c---glossary)
- [Appendix D - Open Items and Untested Procedures](#appendix-d---open-items-and-untested-procedures)
- [Appendix E - User Interface Design, Color System, and Layout Arrangement](#appendix-e---user-interface-design-color-system-and-layout-arrangement)

---

# 1. System Overview and Requirements

## 1.1 Capstone Project Title and Brief Description

**BantayAyuda** is a relief-goods and aid-distribution tracking Progressive Web Application (PWA) built for the Municipal Social Welfare and Development Office (MSWDO) of Manolo Fortich, Bukidnon. The municipality is composed of 22 barangays, and the system is designed to give the office one accurate, auditable record of donations received and aid released to households.

The system tracks:

- **Donations** received from donors, including item, quantity, category, barangay, expiry date, and privacy flag.
- **Inventory** on hand per item, kept in sync automatically from confirmed donations.
- **Household aid** - which household received which item, when, and from which donation.
- **Batch distributions** - one distribution event planned for many households at once.
- **Reports** - beneficiary, barangay, donor, stock, and weekly summaries, plus Requisition and Issue Slips (RIS).
- **News and messages** between the MSWDO, donors, and households.

It has four experiences:

| Experience | Who uses it | Entry point |
| --- | --- | --- |
| Public landing | Anyone | `/` |
| Donor portal | People who donate | `/donor/login` |
| Beneficiary portal | Households receiving aid | `/beneficiary/login` |
| Admin workspace | MSWDO staff / administrators | `/admin/login` |

A key design decision is that the browser talks **directly** to Supabase (the cloud database service). There is **no custom application server**. All security therefore depends on PostgreSQL Row Level Security (RLS) policies, which are described in Section 3.

## 1.2 Purpose and Scope of This Manual

This manual is the technical guide for the administrators and IT personnel who will operate BantayAyuda after turnover. It covers:

- what the system is and what it needs to run;
- how to install, configure, and verify a deployment;
- how to administer accounts, roles, and security;
- how to maintain and monitor the system;
- how to back up and restore data;
- how to diagnose common problems.

It is **not** a user handbook for donors or households. End-user instructions are available inside the application (the Admin Manual page at `/admin/manual`, the public privacy notice at `/privacy`, and the help text on each form).

## 1.3 System Users and Portals

| Role (`profiles.role`) | Portal | Main capabilities |
| --- | --- | --- |
| Public visitor (no account) | `/` | View public donation feed, barangay map, and totals |
| `donor` | `/donor/*` | View own donations, distribution status, news; send messages |
| `beneficiary` | `/beneficiary/*` | Maintain household details, view aid and QR code, aid history, privacy requests |
| `admin` | `/admin/*` | Record donations, manage inventory, verify households, assign and release aid, plan batches, reports, news, archive |

## 1.4 Hardware Requirements

BantayAyuda is a web application. The "server" is a managed cloud service, so there is no on-premises server to buy. The requirements below are what the office and the development team actually need.

### 1.4.1 Client devices (MSWDO staff, donors, households)

| Component | Minimum | Recommended |
| --- | --- | --- |
| Device | Smartphone, tablet, or laptop | Android phone with a rear camera for QR scanning, plus a laptop for reports |
| Processor | 1.5 GHz dual-core | Quad-core or better |
| Memory (RAM) | 2 GB | 4 GB or more |
| Free storage | 200 MB (browser cache) | 1 GB |
| Camera | Required only for scanning household QR codes | Rear camera with autofocus |
| Display | 360 px wide | 1366 x 768 or larger for the admin workspace |
| Internet connection | 3G, intermittent tolerable for cached views | 5 Mbps stable broadband |
| Printer | Optional | A4 / Letter printer for reports and RIS |

> Offline note: the installed PWA can display cached pages and queue donation entries, but login, household verification, aid assignment, and QR release all require an internet connection.

### 1.4.2 Development and administration workstation

| Component | Minimum | Recommended |
| --- | --- | --- |
| Operating system | Windows 10, macOS 12, or Ubuntu 20.04 | Windows 11 / current macOS / Ubuntu LTS |
| Processor | Dual-core | Quad-core |
| Memory (RAM) | 8 GB | 16 GB |
| Free disk | 3 GB | 10 GB or more |
| Internet | Required for `npm install` and Supabase access | 10 Mbps |

### 1.4.3 Cloud infrastructure

| Service | Purpose | Capacity |
| --- | --- | --- |
| Supabase project | PostgreSQL database, Authentication, Storage, Realtime | Supabase-managed; a Free or Pro plan is sufficient for the capstone |
| Vercel | Static hosting of the built PWA | Free (Hobby) plan is sufficient |
| GitHub | Source code repository | Free plan |

No physical server, domain controller, or local database server is required.

## 1.5 Software Requirements

### 1.5.1 Development tools

| Software | Version used | Purpose |
| --- | --- | --- |
| Node.js | 18 LTS or later (20 LTS recommended) | Runs Vite and the build |
| npm | 9 or later | Dependency installation |
| Git | 2.30 or later | Version control |
| Visual Studio Code | Latest | Recommended editor |
| PowerShell / Terminal | Built in | Running commands |

> Vite 5 requires Node.js 18 or newer. Older Node versions produce build errors.

### 1.5.2 Runtime (client browser)

| Browser | Support |
| --- | --- |
| Google Chrome (desktop and Android) | Recommended - best camera QR support |
| Microsoft Edge | Supported |
| Mozilla Firefox | Supported (camera scanning may be limited) |
| Safari (iOS / macOS) | Supported; PWA install via "Add to Home Screen" |

Camera-based QR scanning needs a secure context (HTTPS) and camera permission. Manual code entry is always available as a fallback.

### 1.5.3 Application dependencies

The application's dependencies are declared in `package.json`:

**Runtime dependencies**

| Package | Version | Role |
| --- | --- | --- |
| `react`, `react-dom` | ^18.3.1 | User interface |
| `react-router-dom` | ^6.26.2 | Routing |
| `@supabase/supabase-js` | ^2.45.4 | Database, Auth, Storage, Realtime client |
| `qrcode.react` | ^4.2.0 | Generates household aid QR codes |
| `jsqr` | ^1.4.0 | Reads QR codes from the camera |
| `leaflet`, `react-leaflet` | ^1.9.4, ^4.2.1 | Barangay map |

**Development dependencies**

| Package | Version | Role |
| --- | --- | --- |
| `vite` | ^5.4.8 | Build tool and dev server |
| `@vitejs/plugin-react` | ^4.3.1 | React support in Vite |
| `tailwindcss`, `postcss`, `autoprefixer` | ^3.4.13, ^8.4.47, ^10.4.20 | Styling pipeline |
| `vite-plugin-pwa` | ^2.0.0 | Service worker, offline cache, installable app |
| `gh-pages` | ^6.3.0 | Legacy static deployment |

### 1.5.4 Backend platform

| Component | Detail |
| --- | --- |
| Database | PostgreSQL, hosted by Supabase |
| Authentication | Supabase Auth (email + password) |
| Storage | Supabase Storage buckets: `avatars`, `news` |
| Realtime | Supabase Realtime (`postgres_changes`) |
| Hosting | Vercel (static SPA with rewrites) |

## 1.6 Technologies and Tools Used

| Layer | Technology |
| --- | --- |
| Frontend framework | React 18 (JavaScript / JSX, no TypeScript) |
| Build tool | Vite 5 |
| Routing | React Router 6 (`BrowserRouter`) |
| Styling | Tailwind CSS 3.4 + CSS variables |
| Maps | Leaflet / react-leaflet |
| QR generation | `qrcode.react` |
| QR scanning | `jsqr` + device camera |
| Offline | `vite-plugin-pwa` service worker + IndexedDB queue |
| Backend | Supabase (PostgreSQL, Auth, Storage, Realtime, RLS) |
| Hosting | Vercel |
| Source control | Git + GitHub |
| Documentation | Markdown, Mermaid diagrams |

## 1.7 System Architecture

### 1.7.1 Architecture style

BantayAyuda is a **three-tier, serverless single-page application**:

1. **Presentation tier** - the React PWA running in the browser (installed or in a tab).
2. **Application logic tier** - client-side JavaScript plus PostgreSQL functions and triggers inside Supabase. There is no custom API server.
3. **Data tier** - Supabase PostgreSQL with Row Level Security, plus Storage buckets.

Because there is no custom server, the security boundary is the database. The public `anon` key is shipped in the frontend by design; it can only do what RLS policies allow.

### 1.7.2 Context diagram

```mermaid
flowchart LR
  PV[Public visitor] --> UI
  D[Donor] --> G
  H[Household / beneficiary] --> G
  S[MSWDO staff / admin] --> G

  subgraph FE["Frontend - BantayAyuda PWA (React + Vite + Tailwind)"]
    UI[Pages and components]
    G[PortalGuard + role check]
    Q[Offline queue - IndexedDB]
    SW[Service worker cache]
  end

  subgraph SB["Supabase project"]
    A[Auth - email / password]
    P[(PostgreSQL + RLS)]
    ST[(Storage - avatars, news)]
    RT[Realtime]
  end

  G --> A
  UI --> P
  UI --> ST
  UI --> RT
  UI --- Q
  UI --- SW
```

**Figure 1-1.** System context diagram.

### 1.7.3 Deployment diagram

```mermaid
flowchart TB
  Dev[Developer workstation] -->|git push| GH[GitHub repository]
  GH -->|import and build| V[Vercel CDN]
  V -->|HTTPS static files| B[Browser / installed PWA]
  B <-->|HTTPS + anon key| S[Supabase: Auth, PostgreSQL, Storage, Realtime]
  Admin[System administrator] -->|Dashboard / SQL Editor| S
  Admin -->|Environment variables| V
```

**Figure 1-2.** Deployment diagram.

### 1.7.4 Component responsibilities

| Component | Responsibility |
| --- | --- |
| `src/App.jsx` | Declares every route and which routes are guarded |
| `src/components/PortalGuard.jsx` | Keeps donor, beneficiary, and admin portals separate |
| `src/lib/portalRole.js` | Checks and caches the signed-in account role |
| `src/lib/supabase.js` | Creates the Supabase client from environment variables |
| `src/lib/offlineQueue.js` | Stores queued donation writes in IndexedDB and uploads them later |
| `src/pages/admin/*` | All staff screens |
| `supabase/schema.sql` | Base database schema, triggers, functions, and RLS policies |
| `supabase/migrations/*.sql` | Incremental, idempotent database changes applied in filename order |

### 1.7.5 Environment inventory

| Environment | Location | Purpose | Data |
| --- | --- | --- | --- |
| Development | Developer workstation (`npm run dev`, `http://localhost:5173`) | Build and test changes | May point to a test Supabase project |
| Production | Vercel deployment URL | Live MSWDO use | Real data |
| Database | Supabase project | Single source of truth | Real data |

> **Recommendation:** use a separate Supabase project for testing. Do not run experiments or destructive SQL against the production database.

---

# 2. System Installation and Configuration

## 2.1 Before You Begin

Gather the following:

- [ ] A GitHub account with access to the source repository
- [ ] A Supabase account (free tier is acceptable)
- [ ] A Vercel account
- [ ] Node.js 18+ and npm installed
- [ ] Git installed
- [ ] The MSWDO staff registration code (held by the MSWDO - never written in this manual)
- [ ] A responsible administrator who will own the Supabase and Vercel accounts

**Accounts and ownership.** The Supabase project and Vercel project should belong to the MSWDO (not a personal student account) so the office retains control after turnover.

## 2.2 Development Workstation Setup

**[Verified]**

1. Install Node.js 18+ from <https://nodejs.org> and confirm:

   ```powershell
   node --version
   npm --version
   ```

2. Install Git from <https://git-scm.com> and confirm:

   ```powershell
   git --version
   ```

3. Clone the repository and enter the folder:

   ```powershell
   git clone <repository-url>
   cd bantayayuda
   ```

4. Install dependencies:

   ```powershell
   npm install
   ```

   This installs every package listed in `package.json` (React, Supabase client, Vite, Tailwind, PWA plugin, and so on).

## 2.3 Supabase Project Setup

**[Verified]**

1. Sign in at <https://supabase.com> and choose **New project**.
2. Fill in:
   - **Organization / project name:** `bantayayuda`
   - **Database password:** a strong password, stored in the office password manager (never in this document)
   - **Region:** Singapore (closest to the Philippines)
3. Wait for the project to finish provisioning.
4. Keep the **Project Settings -> API** page open - you will need the **Project URL** and the **anon public key** in Section 2.8.

**[Screenshot]** Figure 2-1. The Supabase project creation form.

## 2.4 Database Schema and Migrations

**[Verified]**

The database is built in two stages: first the base schema, then every migration in filename order.

1. In Supabase, open **SQL Editor**.
2. Open `supabase/schema.sql` from the repository, paste its full contents into the editor, and click **Run**.
   - This creates the core tables (`profiles`, `beneficiaries`, `donations`, `distributions`, `donation_flags`), the `handle_new_user` trigger, `is_admin()`, the base RLS policies, `delete_archived_record()`, and `public_stats()`.
3. Run every file in `supabase/migrations/` **in filename order** (oldest date first). For each file: open it, paste it, and click **Run**. See Appendix B for the full register.
4. If Supabase shows a dialog asking about Row Level Security, choose **Run and enable RLS**, never "Run without RLS".

> **Why in order?** Later migrations depend on tables and columns created by earlier ones (for example, the batch and aid-limit migrations build on the verified-assigned-aid migration). Running them out of order can fail or leave the schema inconsistent.

> **Idempotency:** migration files are written to be safe to re-run (`if not exists`, `create or replace`, `drop ... if exists`). If one fails, read the error, fix the cause, and run that file again.

**[Screenshot]** Figure 2-2. SQL Editor after a successful migration run.

### 2.4.1 What the migrations add (summary)

| Area | Migrations |
| --- | --- |
| Archive and permanent delete | `20261109_archive_permanent_delete`, `20261109_distribution_archive`, `20261105_return_distribution_stock` |
| Public feed and privacy masking | `20261113_donation_archive_public_feed`, `20261128_public_and_donor_privacy` |
| Beneficiary accounts and claims | `20261112_beneficiary_comments`, `20261128_beneficiary_claims`, `20261128_portal_role_separation`, `20261130_beneficiary_username`, `20261207_beneficiary_signup_household` |
| Stock correctness | `20261128_no_claim_stock_deduction`, `20261130_inventory_expiration_date`, `20261205_donation_expiration_date` |
| Admin registration | `20261128_admin_registration` |
| Aid assignment, limits and batches | `20261201_verified_assigned_aid`, `20261202_batch_management`, `20261204_beneficiary_aid_limits` |
| Household lifecycle | `20261203_beneficiary_transfer_deceased` |
| Notifications, inbox, news | `20261206_notifications`, `20261208_admin_inbox`, `20261211_news`, `20261212_news_multiple_images`, `20261213_donation_recorded_notification` |
| Donor accounts | `20261209_donor_account_delete`, `20261210_donor_archive` |
| Realtime | `20261214_inventory_realtime` |
| Data privacy | `20261215_beneficiary_privacy_consent` |
| Public map and validation | `20261216_public_barangay_map`, `20261217_household_name_check` |

## 2.5 Storage Buckets

**[Verified]**

The application uses two Supabase Storage buckets:

| Bucket | Public read | Who may write | Contents |
| --- | --- | --- | --- |
| `avatars` | Yes | Donor / beneficiary (own files) | Profile photos |
| `news` | Yes | Admin only | News post images |

Create them in **Storage** if they do not exist, and confirm the bucket policies match the table above. No signature bucket is needed - aid is confirmed by QR scanning, not by e-signature.

## 2.6 Authentication Configuration

**[Verified]**

1. In Supabase go to **Authentication -> Providers** and confirm **Email** is enabled.
2. Decide whether **Confirm email** is on. If it is on, users must click the link before signing in.
3. Go to **Authentication -> URL Configuration**:
   - **Site URL:** the production URL (for example `https://bantayayuda.vercel.app`)
   - **Redirect URLs:** add the production URL and `http://localhost:5173`, plus the password-reset target:
     - `https://<production-domain>/reset-password`
     - `http://localhost:5173/reset-password`
4. Save.

> If these URLs are wrong, password-reset and confirmation emails open the wrong page.

## 2.7 Realtime Publication

**[Verified]**

Realtime updates require each table to be in the `supabase_realtime` publication. The migrations add `notifications` and `inventory`. If realtime does not update:

1. Open **Database -> Publications -> `supabase_realtime`**.
2. Confirm `notifications` and `inventory` are listed.
3. If not, run the corresponding migration again (`20261206_notifications.sql`, `20261214_inventory_realtime.sql`).

RLS still applies to realtime - a user only receives changes they are allowed to read.

## 2.8 Environment Variables

**[Verified]**

The frontend reads two variables from `.env` (locally) or from the hosting provider's environment settings (production):

| Variable | Where to get it | Example format |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase -> Project Settings -> API -> Project URL | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Supabase -> Project Settings -> API -> anon public key | `<long anon JWT>` |

Local setup:

```powershell
Copy-Item .env.example .env
```

Then edit `.env` and replace the placeholders with the real values.

> **Security rules**
> - `.env` must never be committed to Git (confirm it is listed in `.gitignore`).
> - Only the **anon** key belongs in the frontend. The **service_role** key bypasses RLS and must never appear in the browser, the repository, or this manual.
> - Rotate the anon key (Supabase -> API settings) if it is ever exposed together with a misconfigured RLS policy.

## 2.9 Running the Application Locally

**[Verified]**

```powershell
npm run dev
```

Open <http://localhost:5173>. The landing page should load and the public feed should show confirmed, non-private donations.

To test the production build locally:

```powershell
npm run build
npm run preview
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run deploy` | Legacy GitHub Pages deployment (not used for Vercel) |

> Never edit files inside `dist/` by hand - it is generated output.

## 2.10 Production Build and Deployment (Vercel)

**[Verified]**

1. Push the repository to GitHub.
2. In Vercel choose **Add New -> Project** and import the repository.
3. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`.
4. Under **Project Settings -> Environment Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy.
6. Open the deployment URL and verify the landing page.

### 2.10.1 SPA deep-link rewrites

`vercel.json` rewrites `/donor/*`, `/beneficiary/*`, `/admin/*`, and `/reset-password` to `index.html`. Without these rewrites, refreshing a deep link returns a 404 because the server looks for a file that does not exist. Keep this file in the repository.

On GitHub Pages-style static hosts, `public/404.html` plus the restore script in `index.html` perform the same job.

## 2.11 PWA Configuration

**[Verified]**

`vite.config.js` configures `vite-plugin-pwa` with:

- automatic update (`registerType: 'autoUpdate'`);
- app name and theme colour;
- icons `pwa-192.png` and `pwa-512.png`;
- runtime caching of Supabase REST reads with `NetworkFirst` (short-lived donation cache, longer general API cache).

The service worker caches the app shell, which is why the app opens offline. It is also why a **stale build** can appear after a deployment - see Troubleshooting T-06.

## 2.12 Creating the First Administrator

**[Verified]**

Administrators are not created by public self-registration.

**Option A - Supabase dashboard (recommended for the first admin):**

1. Go to **Authentication -> Users -> Add user** and create the account with an email and strong password.
2. Open **Table Editor -> profiles** and set the matching row's `role` to `admin` and fill `full_name`.

**Option B - Admin registration page (for additional MSWDO staff):**

1. Open `/admin/login` and choose **Register**.
2. The staff member enters their details and the single MSWDO code.
3. The database validates the code against `admin_invite_codes`; metadata alone cannot grant admin access.

> The MSWDO code is a shared secret. It is seeded by migration `20261128_admin_registration.sql`, is reusable, and is never displayed in the application. Store it with the MSWDO, not in the repository or this manual.

## 2.13 Installation Verification Checklist

**[Verified]** - perform these checks after every fresh deployment.

| # | Check | Expected result | Pass? |
| --- | --- | --- | --- |
| 1 | `npm install` | Completes without errors | [ ] |
| 2 | `npm run build` | Creates `dist/` without errors | [ ] |
| 3 | Landing page `/` | Loads, shows public feed and map | [ ] |
| 4 | Devtools console | No "Missing VITE_SUPABASE_URL..." warning | [ ] |
| 5 | `/donor/login` | Donor can sign in / register | [ ] |
| 6 | `/beneficiary/login` | Household can register and sign in | [ ] |
| 7 | `/admin/login` | Admin can sign in and set a PIN | [ ] |
| 8 | Record a test donation | Appears in inventory (stock increases) | [ ] |
| 9 | Assign aid to a test household | QR appears in the household dashboard | [ ] |
| 10 | Release the QR | Record appears in Distribution record | [ ] |
| 11 | Archive the test donation | Stock decreases and it leaves the public feed | [ ] |
| 12 | Refresh a deep link (for example `/admin/reports`) | Page reloads instead of 404 | [ ] |
| 13 | Install the PWA | "Install app" prompt works | [ ] |
| 14 | Password reset email | Opens `/reset-password` on the deployed domain | [ ] |

> Use a test household and a disposable donation for checks 8-11, then archive them.

## 2.14 Re-deploying After a Database Change

**[Verified]**

1. Add a **new** migration file named `YYYYMMDD_short_description.sql`; never edit an old migration.
2. Make it idempotent.
3. Run it in the Supabase SQL Editor (development project first, then production).
4. Rebuild and redeploy the frontend if the change affects UI code:

   ```powershell
   npm run build
   ```

5. Push to GitHub; Vercel redeploys automatically.
6. Re-run the relevant checks from Section 2.13.

---

# 3. System Administration and Security

## 3.1 Administrator Roles and Responsibilities

| Role | Who | Responsibilities |
| --- | --- | --- |
| **System owner** | MSWDO head / authorized representative | Owns the Supabase and Vercel accounts; approves access and data requests |
| **System administrator** | MSWDO IT personnel | Manages accounts and roles, applies migrations, monitors the system, performs backups, handles incidents |
| **Data protection officer (DPO)** | Designated MSWDO officer | Handles privacy requests, breach reporting, retention policy (RA 10173) |
| **MSWDO staff** | Frontline staff | Day-to-day encoding, household verification, aid release, reports |
| **Developer / maintainer** | Larana Group or successor | Code changes, new migrations, technical escalation |

### 3.1.1 Responsibility matrix (RACI)

| Activity | Owner | Admin | DPO | Staff | Developer |
| --- | --- | --- | --- | --- | --- |
| Create / remove admin accounts | A | R | C | - | C |
| Apply database migrations | A | R | - | - | C |
| Daily operations (donations, aid) | I | C | - | R | - |
| Backups | A | R | - | - | C |
| Privacy requests | A | C | R | C | - |
| Incident response | A | R | R | C | C |
| Code changes | I | C | - | - | R |

R = Responsible, A = Accountable, C = Consulted, I = Informed.

## 3.2 User Account and Access Permission Management

### 3.2.1 Account model

**[Verified]**

- Every account is an `auth.users` row in Supabase Auth.
- A trigger (`handle_new_user`) creates a matching `profiles` row with `full_name`, `username`, and `role`.
- `profiles.role` is the source of truth: `donor`, `admin`, or `beneficiary`.
- `PortalGuard` prevents an account from entering another portal. RLS enforces the same rule in the database.

| Role | Created by | Can access |
| --- | --- | --- |
| `donor` | Public donor registration | Donor portal, own data |
| `beneficiary` | Public household registration | Beneficiary portal, own household row |
| `admin` | First admin via Supabase; others via admin registration with MSWDO code | Admin workspace |

### 3.2.2 Viewing and managing accounts

**[Verified]**

Use **Supabase -> Authentication -> Users** for the login itself, and **Table Editor -> profiles** for the role and archive state.

Common tasks:

| Task | Procedure |
| --- | --- |
| Create an admin | Auth -> Users -> Add user, then set `profiles.role = 'admin'` |
| Change a role | Table Editor -> profiles -> edit `role` (use carefully - it changes the portal) |
| Disable a donor | Set `profiles.archived_at` (or Archive in the donor registry). They can no longer sign in |
| Restore a donor | Clear `archived_at` from the Archive page or the table |
| Delete a donor login | Archive first, then Delete forever in Archive (`admin_delete_donor`) |
| Reset a password | Auth -> Users -> user menu -> reset password (sends email), or send a reset link |
| Disable an admin | Change their `role` or delete the auth user; confirm they are offboarded first |

> **Never** change your own role to something else while signed in as the only admin - you can lock yourself out.

### 3.2.3 Admin registration and the MSWDO code

**[Verified]**

- There is exactly **one** reusable MSWDO code. There is no code generator and no code management screen.
- The database validates it, so editing signup metadata in the browser cannot create an admin.
- The code is never displayed in the app.
- If the code must be changed: an administrator updates the `admin_invite_codes` table in Supabase (SQL Editor), then securely notifies MSWDO staff.

### 3.2.4 Device PIN lock

**[Verified]**

The admin workspace is protected by a local PIN on shared devices:

| Setting | Behaviour |
| --- | --- |
| PIN length | 4-6 digits |
| Wrong attempts | 5 wrong attempts trigger a 30-second lockout |
| Auto-lock | After 5 minutes in the background |
| Forgot PIN | Sign in again with email and password (needs internet) |

> The PIN is a convenience lock for a shared device. It does **not** replace the Supabase password. Never share a PIN or write it on the device.

### 3.2.5 Account lifecycle and offboarding

**[Verified]** for the system features; **[Proposed]** for the office checklist.

When a staff member leaves or changes role:

1. Identify their account in Supabase Auth and `profiles`.
2. Reset the password or delete the auth user (after confirming with the owner).
3. If they are an admin, reduce access immediately.
4. Change the MSWDO code if the person knew it.
5. Update the office access register.
6. Confirm no personal device still has an active session (sessions expire, but the PWA may keep a cached role; a sign-out clears it).

## 3.3 System Security Measures

### 3.3.1 Row Level Security (RLS)

**[Verified]**

RLS is the real security boundary because the browser holds the anon key.

- Every table has RLS enabled with explicit policies.
- Admin policies call `public.is_admin()`, a `security definer` function that checks the caller's role.
- `security definer` functions set `search_path = public` to prevent search-path attacks.
- Public reads go through limited policies or functions (masked donor initial, first name only), not raw tables.
- RLS failures are **silent**: a blocked UPDATE or DELETE returns zero rows and no error. Application code must check the returned rows, not just `error`.

**Rule for developers:** never bypass RLS by shipping the service_role key to the frontend. If a query is blocked, fix the policy in a new migration.

### 3.3.2 Key and secret management

**[Verified]**

| Secret | Where it lives | Rule |
| --- | --- | --- |
| Supabase anon key | Frontend `.env` / Vercel env vars | Public by design; rely on RLS |
| Supabase service_role key | Supabase dashboard only | Never in frontend, repo, screenshots, or chat |
| Database password | Password manager | Never in the repo |
| MSWDO registration code | Held by MSWDO | Never displayed in the app or documented |
| Admin PIN | Staff member's memory | Never written down or shared |

Checklist:

- [ ] `.env` is in `.gitignore`.
- [ ] No secret appears in screenshots or documentation.
- [ ] Access to the Supabase and Vercel projects is limited to named administrators.
- [ ] Two-factor authentication is enabled on the Supabase, Vercel, and GitHub accounts.

### 3.3.3 Portal separation

**[Verified]**

Donor, beneficiary, and admin portals are separate in the UI (`PortalGuard`) **and** in the database (RLS plus role checks in the claim/release functions). A donor account cannot log into the beneficiary portal or create a household row, even if they edit the page URL or browser storage.

### 3.3.4 Privacy and data minimisation

**[Verified]**

- Public donor names are masked to the first letter; the donor dashboard shows only the household head's first name.
- Email and contact details are not exposed in public or cross-portal views.
- Donors can mark a donation private.
- Sensitive blood/health donations require the donor's explicit consent before saving, and medical details are kept out of public fields.
- Household registration requires consent to the privacy notice; the consent time and notice version are stored on `profiles`.

### 3.3.5 Storage security

**[Verified]**

- `avatars`: users write only their own files; public read.
- `news`: only admins write; public read.
- Keep bucket policies in place; never make a private bucket public by accident.

### 3.3.6 Authentication and transport

**[Verified]**

- Passwords are handled by Supabase Auth (hashed, never stored by the app).
- All traffic uses HTTPS (Vercel and Supabase).
- Sessions are JWTs handled by the Supabase client; signing out clears the local session.
- Email confirmation and password recovery are configured in Supabase Auth.

### 3.3.7 Data privacy compliance (RA 10173)

**[Verified]** where system features exist; **[Proposed]** where office policy is still needed.

| Requirement | System support | Status |
| --- | --- | --- |
| Notice and consent | `/privacy` notice, consent at household signup, `record_my_consent` | Implemented (donor signup consent is still missing) |
| Right to access | JSON export in Settings -> Privacy | Implemented |
| Correction / erasure / objection / portability | `privacy_requests` reviewed by staff; erasure through archive/delete | Implemented (process is manual) |
| Retention schedule | Archive / restore / delete forever | Partially implemented - written retention schedule still needed **[Proposed]** |
| Breach reporting | Described in the privacy notice | Formal procedure and named DPO still needed **[Proposed]** |
| Access audit trail | None | Not implemented - recommended **[Proposed]** |

> **Handling sensitive data:** never copy donor or household lists to personal phones, chats, or email. Report suspected breaches to the MSWDO data protection officer immediately.

## 3.4 Administrative Commands and Tools

### 3.4.1 Daily tools

| Tool | Used for |
| --- | --- |
| Supabase Dashboard | Users, roles, table data, SQL Editor, storage, logs, backups, settings |
| Vercel Dashboard | Deployments, environment variables, build logs, domains |
| GitHub | Source history, issues, pull requests |
| VS Code / terminal | Running `npm` commands and editing migrations |
| Browser DevTools | Checking console errors, network requests, camera permission, service worker |

### 3.4.2 Useful read-only SQL diagnostics

Run these in **SQL Editor**. They only read data.

**List administrators and their status**

```sql
select p.id, p.full_name, p.email, p.role, p.archived_at
from public.profiles p
where p.role = 'admin'
order by p.full_name;
```

**Count accounts by role**

```sql
select role, count(*) as accounts,
       count(*) filter (where archived_at is not null) as archived
from public.profiles
group by role
order by role;
```

**Inventory on hand**

```sql
select item, unit, quantity_on_hand, expiration_date
from public.inventory
order by item;
```

**Recent released aid (audit view)**

```sql
select serial_number, household_head, item, quantity,
       released_at, released_by, archived_at
from public.distributions
where released_at is not null
order by released_at desc
limit 25;
```

> Column names may grow as migrations are added. If a query reports an unknown column, open the table in **Table Editor** to see the current columns.

**Check for RLS-enabled tables without policies**

```sql
select t.tablename,
       (select count(*) from pg_policies p
        where p.schemaname = 'public' and p.tablename = t.tablename) as policy_count
from pg_tables t
where t.schemaname = 'public'
order by policy_count, t.tablename;
```

Any table with RLS enabled and zero policies is inaccessible to everyone except the service role - investigate before assuming it is a bug.

### 3.4.3 Application commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the development server |
| `npm run build` | Production build (run before every release) |
| `npm run preview` | Test the built app locally |
| `git status` / `git log` | Check what changed |
| `git push` | Trigger a Vercel deployment |

### 3.4.4 Changing the database

1. Create `supabase/migrations/YYYYMMDD_description.sql`.
2. Write idempotent SQL.
3. Test on a **test** Supabase project.
4. Run it in the production SQL Editor.
5. Verify with the diagnostics above.
6. Commit the migration file.

## 3.5 Security Incident Response

**Status:** office procedure recommended; the technical steps are **[Proposed]** and must be rehearsed.

1. **Contain** - if an account is compromised, reset its password, sign out sessions (Supabase Auth), and reduce its role.
2. **Preserve evidence** - export Supabase logs before making changes.
3. **Notify** - inform the system owner and the DPO. Personal-data breaches are handled under RA 10173.
4. **Remediate** - rotate any exposed key, fix the misconfigured policy in a new migration, and redeploy.
5. **Review** - document what happened, the impact, and what changed, then update this manual.
6. **Communicate** - use the breach-reporting process in the privacy notice if personal data was affected.

---

# 4. System Maintenance

## 4.1 Regular Maintenance Procedures

| Area | Procedure | Frequency | Status |
| --- | --- | --- | --- |
| Archive review | Open Admin -> Archive; restore anything archived by mistake; permanently delete only what is approved and past retention | Monthly | **[Verified]** feature, **[Proposed]** schedule |
| Database backups | Verify the latest Supabase backup and keep an off-platform copy (Section 5) | Daily / weekly | **[Proposed]** |
| Dependency updates | `npm outdated`, review, update, `npm run build`, test, deploy | Quarterly | **[Proposed]** |
| Migration review | Confirm every repository migration is applied in production | Monthly | **[Proposed]** |
| Storage cleanup | Remove orphaned avatars/news images that are no longer referenced | Quarterly | **[Proposed]** |
| Expiry monitoring | Check the dashboard's expiring-within-30-days stock alert and dispose of expired goods per MSWDO rules | Weekly | **[Verified]** alert, **[Proposed]** procedure |
| Account review | Review admin and donor accounts; archive inactive or departed users | Quarterly | **[Proposed]** |
| Log review | Check Supabase logs (Auth, API, database) for errors or abuse | Weekly | **[Proposed]** |
| PWA cache check | Confirm staff devices run the current build after a deployment | Each release | **[Proposed]** |
| Privacy requests | Resolve open `privacy_requests` | Within the legal period | **[Verified]** feature, **[Proposed]** SLA |
| Maintenance log | Record every maintenance action | Every action | **[Proposed]** |

## 4.2 Software Updates and Version Management

### 4.2.1 Version control policy

**[Verified]**

- The repository is the source of truth. `dist/` is generated output and is never edited.
- Database changes are **new** migration files; old migrations are never edited or deleted.
- Each release is a Git commit (or tag) that can be redeployed.

### 4.2.2 Updating frontend dependencies

**[Proposed]** - not yet performed by the group.

```powershell
npm outdated
npm update
npm run build
npm run preview
```

Rules:

1. Update one family at a time (for example React, then Vite, then Tailwind).
2. Read the release notes for breaking changes.
3. Always run `npm run build` and click through the main flows before deploying.
4. Commit `package.json` and `package-lock.json` together.
5. Deploy, then verify with Section 2.13.

### 4.2.3 Applying database migrations

**[Verified]**

1. Read the new migration.
2. Run it on a test Supabase project.
3. Run it on production.
4. Verify the affected feature.
5. Keep the file in the repository.

### 4.2.4 Supabase and Vercel platform updates

**[Proposed]**

- Supabase upgrades PostgreSQL and the platform on its own schedule. Review the project's health and changelog notes.
- Keep the Node version for Vercel aligned with the one used locally (set it in the Vercel project settings).
- After any platform change, re-run the verification checklist.

## 4.3 System Performance Monitoring

### 4.3.1 Where to look

| Source | What it shows |
| --- | --- |
| Supabase Dashboard -> Reports / Logs | API requests, database load, slow queries, Auth errors |
| Vercel Dashboard -> Deployments / Analytics | Build status, bandwidth, page load |
| Browser DevTools -> Network / Performance | Client-side slowness |
| Browser DevTools -> Console | JavaScript errors |
| Admin dashboard | Stock levels, expiry alerts, activity snapshot |

### 4.3.2 Known pressure points

From the system design (assessment, **not measured**):

- `ReportsTab` loads every donation, distribution, inventory, donor, and beneficiary row into the browser at once. Large datasets will slow it down. Recommended improvements: pagination and indexes on hot columns.
- Each QR release is a database transaction with a per-household advisory lock. Many simultaneous releases are serialized per household, which is correct but can be slow at scale.
- Realtime subscriptions add load during a major disaster when many devices reconnect.
- No load test or capacity plan has been performed.

### 4.3.3 Performance checklist

**[Proposed]** monthly:

- [ ] Measure the time to open Reports with the current data volume.
- [ ] Check Supabase slow-query logs.
- [ ] Confirm no repeated JavaScript errors in the console.
- [ ] Confirm realtime updates still arrive on the beneficiary dashboard.
- [ ] Review storage usage (avatars/news).

## 4.4 Recommended Maintenance Schedule

| When | Task | Section |
| --- | --- | --- |
| Daily | Confirm donations recorded; check stock alerts | 4.1 |
| Daily | Confirm automated backup exists (or run the manual backup) | 5.2 |
| Weekly | Review expiring stock, logs, and offline queue errors | 4.1, 4.3 |
| Weekly | Off-platform backup copy | 5.2 |
| Monthly | Archive review, performance check, restore test on a test project | 4.1, 5.5 |
| Quarterly | Dependency updates, account review, storage cleanup | 4.2, 4.1 |
| Per release | `npm run build`, verification checklist, PWA cache check | 2.13 |
| Per database change | Test migration, production migration, verify | 4.2.3 |
| Annually | Review this manual, review retention schedule, rehearse incident response | All |

### 4.4.1 Maintenance log template

| Date | Performed by | Task | Result | Follow-up | Next due |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

---

# 5. Backup and Recovery

> **Important:** all backup and restore procedures in this section are marked **[Proposed]** until the group or the administrator actually performs and documents a restore test. Supabase backup availability depends on the subscription plan - confirm it under **Project Settings -> Database -> Backups**.

## 5.1 What Needs to Be Backed Up

| # | Asset | Where it lives | Why it matters | Backup method |
| --- | --- | --- | --- | --- |
| 1 | PostgreSQL database (all tables, functions, triggers, policies) | Supabase | All donations, households, aid records, accounts | Supabase backups, `pg_dump` |
| 2 | Auth users | Supabase Auth | Logins for donors, households, admins | Included in `auth` schema dumps; verify separately |
| 3 | Storage objects (`avatars`, `news` files) | Supabase Storage | Profile photos, news images | Dashboard download / scripted copy |
| 4 | Application source code | GitHub (+ local clone) | Rebuildable application | Git history, tag each release |
| 5 | Configuration (env var names, Vercel settings, Auth URLs, bucket policies) | Vercel / Supabase | Reproduce the deployment | Documented in this manual + password manager |
| 6 | Secrets (DB password, service key) | Password manager | Emergency access | Password manager export (secure) |
| 7 | This manual and migrations | Repository / docs | Operations knowledge | Git |

> The `inventory`, `ris`, and `ris_items` tables are created and maintained directly in Supabase; they are covered by the database dump as long as the whole database is dumped.

## 5.2 Backup Procedures

### 5.2.1 Supabase automated backups

**[Proposed]** - availability depends on plan.

1. Open Supabase -> **Project Settings -> Database -> Backups**.
2. Confirm the backup schedule and retention for the current plan.
3. Record the latest backup date in the maintenance log.
4. On plans that offer **Point-in-Time Recovery (PITR)**, consider enabling it - it allows recovery to any moment, which is valuable after an accidental deletion.

> Do not rely on a single provider. Keep an off-platform copy as well.

### 5.2.2 Manual database dump with `pg_dump`

**[Proposed]** - requires the PostgreSQL client tools and the database connection string.

1. Get the connection string from Supabase -> **Project Settings -> Database -> Connection string** (URI). Use the direct connection or the session pooler for `pg_dump`.
2. Put it in an environment variable for the session only (never in a file that is committed):

   ```powershell
   $env:DATABASE_URL = "postgresql://postgres:<password>@<host>:5432/postgres"
   ```

3. Create a backup folder and run a custom-format dump:

   ```powershell
   New-Item -ItemType Directory -Force -Path backup | Out-Null
   $stamp = Get-Date -Format "yyyyMMdd-HHmm"
   pg_dump --dbname $env:DATABASE_URL --format=custom --no-owner --file "backup\bantayayuda-$stamp.dump"
   ```

4. Also dump schemas that `pg_dump` may exclude by default if you need auth data - check with your provider's documentation.
5. Verify the file is not empty:

   ```powershell
   Get-Item "backup\bantayayuda-*.dump" | Select-Object Name, Length, LastWriteTime
   ```

6. Copy the file to at least two places: an encrypted USB drive kept by the MSWDO and an approved cloud drive. Delete local copies from shared computers.

> A dump contains personal data. Encrypt it and restrict who can open it.

### 5.2.3 Storage bucket backup

**[Proposed]**

**Manual (simple):**

1. Supabase -> **Storage** -> open the bucket.
2. Download the files (or select and download folders).
3. Save them in `backup/storage/avatars/` and `backup/storage/news/` with the backup date.

**Scripted (optional, untested):** Supabase Storage exposes an S3-compatible endpoint, so a tool such as `rclone` can copy it:

```powershell
rclone sync supabase-remote:avatars ./backup/storage/avatars
rclone sync supabase-remote:news ./backup/storage/news
```

Configure the remote with the project's storage endpoint and keys from Supabase -> Storage settings. Test this before relying on it.

### 5.2.4 Code and configuration backup

**[Verified]**

```powershell
git tag -a v1.0 -m "Deployment as of <date>"
git push origin --tags
```

- Keep the repository on GitHub and at least one local clone.
- Keep a written record (this manual) of the environment variable **names**, Auth URLs, and bucket setup.

## 5.3 Recommended Backup Schedule and Retention

| Data | Frequency | Retention | Storage |
| --- | --- | --- | --- |
| Supabase automated backup | Provider schedule | Provider retention (check plan) | Supabase |
| Manual database dump | Weekly, and before every migration | 8 weekly + 12 monthly + 3 yearly | Encrypted USB + approved cloud |
| Storage files | After significant uploads / monthly | 3 months | Encrypted USB + cloud |
| Source code | Every commit / release tag | Indefinite | GitHub |
| Configuration docs | On every change | Indefinite | Repository + manual |

**Recovery targets (proposed):**

- **RPO (acceptable data loss):** 24 hours.
- **RTO (acceptable downtime):** 4 hours for a restore to a working deployment.

> These targets are suggestions for a municipal office and must be approved by the MSWDO.

## 5.4 Restore Procedures

### 5.4.1 Restore from a Supabase automated backup / PITR

**[Proposed]**

1. Supabase -> **Project Settings -> Database -> Backups**.
2. Choose the backup or point in time.
3. Read the warning and confirm. **This overwrites current data.**
4. Wait for the restore to finish.
5. Run the verification checklist (Section 2.13).
6. If the restore was caused by data loss, audit what happened before reopening the system.

### 5.4.2 Restore a `pg_dump` into a new Supabase project (recommended)

**[Proposed]**

Restoring into a fresh project is safer because the current production data stays untouched until you verify.

1. Create a new Supabase project (or a temporary one).
2. Set its connection string in the session:

   ```powershell
   $env:RESTORE_URL = "postgresql://postgres:<password>@<new-host>:5432/postgres"
   ```

3. Restore:

   ```powershell
   pg_restore --dbname $env:RESTORE_URL --no-owner --verbose "backup\bantayayuda-YYYYMMDD-HHmm.dump"
   ```

4. In the new project, re-create the Auth URL configuration, storage buckets and policies, and realtime publication as documented in Section 2.
5. Point a local `.env` at the new project and run the app:

   ```powershell
   npm run dev
   ```

6. Verify data and flows with Section 2.13.
7. When satisfied, update the production environment variables to the new project and redeploy - or restore into production during a maintenance window.

### 5.4.3 Emergency in-place restore (last resort)

**[Proposed]** - destructive; requires owner approval.

```powershell
$env:DATABASE_URL = "postgresql://postgres:<password>@<host>:5432/postgres"
pg_restore --dbname $env:DATABASE_URL --clean --if-exists --no-owner "backup\bantayayuda-YYYYMMDD-HHmm.dump"
```

`--clean` drops the existing objects first. Take a fresh backup of the current state before running it, and expect the app to be down until the restore finishes.

### 5.4.4 Restore storage files

**[Proposed]**

1. Supabase -> Storage -> bucket.
2. Upload the backed-up files, keeping the same paths and file names (avatar URLs stored in `profiles` and image URLs in `news` point to them).
3. Open the app and confirm the images load.

### 5.4.5 Rebuild the application

**[Verified]**

```powershell
git clone <repository-url>
cd bantayayuda
npm install
Copy-Item .env.example .env   # fill in the real values
npm run build
```

Then deploy to Vercel again if necessary.

## 5.5 Recovery Testing

**[Proposed]** - perform at least once per semester.

1. Restore the latest dump into a test Supabase project.
2. Run the app against it locally.
3. Check row counts of the main tables and open a few records.
4. Record the result in the maintenance log.
5. Fix anything that did not restore (missing bucket, wrong Auth URL, and so on).

> A backup that has never been restored is only a hope. The first restore test usually reveals missing steps.

## 5.6 Backup Register Template

| Date | Type (auto / dump / storage / code) | File or location | Size | Verified? | Restore tested? | Kept by |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

---

# 6. Troubleshooting Guide

## 6.1 How to Diagnose

Follow this order:

1. **Reproduce** the problem and note the exact message and screen.
2. **Check the browser console** (F12 -> Console) and the **Network** tab.
3. **Check Supabase logs** (Dashboard -> Logs) for API/Auth/database errors.
4. **Check Vercel build logs** if the deployed site is wrong.
5. **Identify the layer**: browser/PWA, frontend code, deployment, Auth, database/RLS, or data.
6. **Fix the smallest thing** and re-test.
7. **Record** the problem and solution in the maintenance log.

> Remember: a blocked RLS query usually returns **zero rows with no error**. "Nothing happened" often means a missing policy, not a broken button.

## 6.2 Problem Summary Table

| # | Problem | Possible cause | Recommended solution |
| --- | --- | --- | --- |
| T-01 | Blank page or 404 on refresh of a deep link after deployment | SPA rewrite missing or base path wrong | Confirm `vercel.json` rewrites exist, redeploy, test `/admin/reports` directly |
| T-02 | App loads but shows no data; console warns about missing Supabase variables | `.env` missing or Vercel env vars not set | Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, restart dev server or redeploy |
| T-03 | Login fails with "Invalid login credentials" | Wrong password, wrong portal, archived account, or unconfirmed email | Check the portal, reset the password, confirm the email, check `profiles.archived_at` |
| T-04 | Admin is rejected or sent back to login | `profiles.role` is not `admin` | Set the role in Supabase (never self-register an admin without the code) |
| T-05 | A save/update/delete appears to do nothing, with no error | RLS policy missing or the user is not the owner/admin | Inspect policies, test the query in SQL Editor, add a policy via migration |
| T-06 | Old version of the app still shows after a deployment | Service worker cached the previous build | Hard refresh (Ctrl+F5), clear site data, close and reopen the PWA |
| T-07 | QR code not recognised when releasing aid | Wrong code, wrong QR payload, or the aid was already released/archived | Read the code from the household screen, check the record status, use manual entry |
| T-08 | "Already released" error | Two staff scanned the same QR, or the page was stale | Check the Distribution record; a QR can only be released once |
| T-09 | Aid assignment blocked by the aid limit | Household reached the configured maximum | Review Release aid -> Aid limits or archive a wrong record |
| T-10 | Inventory quantity looks wrong | Donation edited/archived, duplicate donation, or an old stock error | Reconcile against the donation ledger; fix the donation record, never edit stock directly |
| T-11 | Offline donation never synced | Browser data cleared, permanent error in the queue, or no connection | Check the offline status pill, use Upload now, keep browser data; re-enter if the queue was lost |
| T-12 | Realtime changes do not appear on the beneficiary dashboard | Table not in the realtime publication or RLS blocks it | Run `20261206_notifications.sql` / `20261214_inventory_realtime.sql`; check publication |
| T-13 | Password-reset or confirmation email opens the wrong page | Auth Site URL / Redirect URLs not configured | Set them in Supabase -> Authentication -> URL Configuration |
| T-14 | Camera QR scanning does not work | Camera permission denied, non-HTTPS context, or unsupported browser | Allow the camera, use HTTPS and Chrome, or type the code manually |
| T-15 | Barangay map covers the phone bottom navigation | CSS stacking order | Keep the map at `z-[35]` and bottom navigation at `z-[38]` (see `docs/SYSTEM_ARCHITECTURE.md`) |
| T-16 | Admin is locked out after wrong PINs | 5 wrong attempts -> 30-second lockout; or 5 minutes in background auto-lock | Wait 30 seconds, or sign in again with email and password |

## 6.3 Detailed Troubleshooting Entries

### T-01 - Blank page or 404 on a deep link

**Symptom:** The site opens at `/`, but refreshing `/admin/reports` shows a 404 or a blank page.

**Possible cause:** The static host is looking for a real file at that path. The SPA needs a rewrite to `index.html`. On Vercel this is `vercel.json`; on GitHub Pages it is `public/404.html` plus the restore script in `index.html`.

**Diagnosis:**
1. Open the URL directly in a new tab.
2. Check the Network tab - the request for the route returns 404.
3. Confirm `vercel.json` exists in the deployed repository.

**Solution:**
1. Confirm the rewrites for `/donor/*`, `/beneficiary/*`, `/admin/*`, and `/reset-password`.
2. Commit and redeploy.
3. Re-test the deep link.

**Prevention:** Keep `vercel.json` under version control and include a deep-link check in the release checklist.

---

### T-02 - App loads but no data appears

**Symptom:** The interface renders, but lists are empty and the console shows a warning such as "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY".

**Possible cause:** The environment file is missing, the variable names are wrong, or the variables were added to Vercel after the last build.

**Diagnosis:**
1. Console: look for the missing-variable warning.
2. Network: requests to `*.supabase.co` fail or are absent.
3. Locally: check that `.env` exists in the project root and contains both variables.

**Solution:**
1. Locally: `Copy-Item .env.example .env`, fill in the values, then stop and restart `npm run dev` (Vite reads env only at startup).
2. On Vercel: add both variables under Project Settings -> Environment Variables, then **redeploy** (env changes do not apply to an existing build).

**Prevention:** Keep the deployment checklist (Section 2.13) and verify after every environment change.

---

### T-03 - Login fails

**Symptom:** "Invalid login credentials" or the user is bounced back to the login page.

**Possible cause:**
- Wrong password or email.
- The account belongs to another portal (for example a donor trying the admin login).
- The account is archived (`profiles.archived_at` is set).
- Email confirmation is enabled but the email was never confirmed.
- The session expired.

**Diagnosis:**
1. Confirm which portal the user should use.
2. In Supabase -> Authentication -> Users, find the account and check its status.
3. In Table Editor -> profiles, check `role` and `archived_at`.

**Solution:**
1. Use the correct portal.
2. Send a password reset, or reset it from the Supabase user menu.
3. If archived, restore it (Archive page or clear `archived_at`) - only if that is intended.
4. Resend the confirmation email if it is unconfirmed.

**Prevention:** Use a clear account register and archive accounts only at offboarding.

---

### T-04 - Admin cannot enter the admin workspace

**Symptom:** A valid login is still rejected or redirected to `/admin/login`.

**Possible cause:** The account's `profiles.role` is `donor` or `beneficiary`, not `admin`.

**Diagnosis:**

```sql
select id, email, role, archived_at
from public.profiles
where email = '<admin-email>';
```

**Solution:**
1. In Table Editor -> profiles, set `role = 'admin'`.
2. Sign out and in again (the role is cached in the browser for offline use).
3. If the account must be new, create it in Supabase Auth and set the role - or use the admin registration page with the MSWDO code.

**Prevention:** Only create admins through the documented process (Section 2.12).

---

### T-05 - A save/update/delete silently does nothing

**Symptom:** The button is clicked, no error appears, but the row is unchanged or missing.

**Possible cause:** RLS blocked the operation. A blocked statement returns zero rows and no error. It may also be a missing policy for that role, or the row belongs to another user.

**Diagnosis:**
1. Reproduce in the browser while watching the Network tab - the Supabase response returns an empty array.
2. Test the same query in the SQL Editor as the database owner (it will succeed, because the owner bypasses RLS - this proves it is an RLS issue).
3. Inspect the policies:

   ```sql
   select schemaname, tablename, policyname, cmd, roles, qual, with_check
   from pg_policies
   where schemaname = 'public'
   order by tablename, policyname;
   ```

**Solution:**
1. Identify the missing policy for that table and operation.
2. Write a new idempotent migration that adds or corrects it (use `public.is_admin()` for admin access).
3. Run it, then retry.

**Prevention:** Keep RLS policies explicit for every table and operation, and have developers check returned rows, not only `error`.

---

### T-06 - Old version still shows after deployment

**Symptom:** A new feature is deployed but staff devices still show the old build.

**Possible cause:** The service worker is serving the cached app shell.

**Diagnosis:** Check the deployment URL in Vercel (latest commit) versus what the device shows; check DevTools -> Application -> Service Workers.

**Solution:**
1. Hard refresh (Ctrl+F5) or clear site data.
2. Close and reopen the installed PWA.
3. On phones: Settings -> Apps -> BantayAyuda -> Storage -> Clear cache.
4. Confirm the new deployment is live.

**Prevention:** Tell staff to reopen the app after a release; keep a release note.

---

### T-07 - QR code is not recognised when releasing aid

**Symptom:** Scanning or typing a household's code returns "not found" or shows the wrong record.

**Possible cause:**
- The code is not the record's `serial_number`.
- The QR was generated for an archived/declined aid.
- A character was misread (O vs 0, I vs 1).
- The camera is scanning a different QR (for example a URL).

**Diagnosis:**
1. Open the household's **My aid & QR** tab and read the code shown there.
2. Look up the record:

   ```sql
   select id, serial_number, household_head, item, quantity,
          released_at, archived_at
   from public.distributions
   where serial_number = '<code>';
   ```

**Solution:**
1. Enter the code manually instead of scanning.
2. If the record is archived, restore it from Archive only if it should still be valid.
3. Re-assign the aid if the QR was declined by mistake.

**Prevention:** Use the copy button on the code where available, and keep the manual-entry field as the fallback.

---

### T-08 - "Already released"

**Symptom:** Releasing a QR fails because it was already released.

**Possible cause:** Two staff scanned the same QR, or a staff member retried after a successful release on a stale screen.

**Diagnosis:** Check the Distribution record for the code and its `released_at` / `released_by`.

**Solution:** Do not release again. Confirm with the household and the record. If the release was a mistake, escalate to the administrator - do not delete audit records casually.

**Prevention:** One staff member releases per household; refresh the page before retrying.

---

### T-09 - Aid limit reached

**Symptom:** Assigning aid or releasing a QR is blocked with a limit warning.

**Possible cause:** The household reached the global or per-household maximum for the configured period (lifetime, yearly, or monthly).

**Diagnosis:** Open **Release aid -> Aid limits** and check the global setting, the household override, and the period. An assigned (unreleased) QR already uses a slot.

**Solution:**
1. If the limit is correct, release no more aid to that household.
2. If the limit is wrong, adjust the setting (admin).
3. If a QR was assigned by mistake, **Decline / cancel this aid** - it frees the slot.
4. Archived records free their slot.

**Prevention:** Review limits before a distribution event.

---

### T-10 - Inventory quantity looks wrong

**Symptom:** Stock on hand does not match what staff expect.

**Possible cause:** Stock moves only through donations (confirmed insert, correction, archive/delete). A corrected or archived donation changes stock. Duplicate donations, invalid quantities (fractions/negatives are ignored), or a past manual edit can all skew it. Claims and releases never change stock by design.

**Diagnosis:**
1. Open Admin -> Inventory and drill into the item - it shows the donations behind it.
2. Cross-check the donation ledger:

   ```sql
   select id, item, quantity, status, archived_at, created_at
   from public.donations
   where item = '<item name>'
   order by created_at;
   ```

3. Compare with `select * from public.inventory where item = '<item name>';`

**Solution:**
1. Correct the offending donation in the UI (edit quantity/item/expiry) - the trigger re-syncs stock.
2. Archive duplicates if they are genuine duplicates.
3. Do **not** edit the inventory table directly unless a documented repair migration exists; direct edits break the trigger's model.

**Prevention:** Enter whole-number quantities, record each donation once, and archive instead of deleting.

---

### T-11 - Offline donation never synced

**Symptom:** A donation recorded while offline is missing online.

**Possible cause:** The queued write is still on the device (network error), it failed permanently, or the browser data was cleared (the queue is per device and is lost if storage is cleared).

**Diagnosis:**
1. Check the offline status indicator in the app.
2. In DevTools -> Application -> IndexedDB, inspect the `bantayayuda-offline` database.
3. Retry with **Upload now** when online.

**Solution:**
1. Reconnect and retry. A network error keeps the item for later.
2. For a permanent error, read the stored error message and fix the cause (for example a missing category), then retry.
3. If the queue is gone, re-enter the donation from the paper record and mark it clearly.

**Prevention:** Do not clear browser data on staff devices; sync before uninstalling the PWA; keep a paper backup for offline entries.

---

### T-12 - Realtime changes do not appear

**Symptom:** Aid assigned in the admin workspace does not appear on the household dashboard until reload.

**Possible cause:** The table is not in the `supabase_realtime` publication, or RLS blocks the event, or the subscription dropped.

**Diagnosis:** Check the publication (Section 2.7) and the browser console for realtime errors.

**Solution:**
1. Run the relevant migration (`20261206_notifications.sql`, `20261214_inventory_realtime.sql`).
2. Reload the page - realtime is a convenience; the data is correct after a reload.
3. Confirm the table is listed in the publication.

**Prevention:** Add new realtime tables in the same migration that creates them.

---

### T-13 - Email links open the wrong page

**Symptom:** The password-reset email opens the landing page or an error page.

**Possible cause:** Supabase Auth URL Configuration is missing the deployed domain or the `/reset-password` redirect.

**Solution:** Set **Site URL** to the production URL and add both `/reset-password` URLs (production and localhost) under **Redirect URLs**, then resend the email.

---

### T-14 - Camera QR scanning does not work

**Symptom:** The scan field shows a black box or a permission error.

**Possible cause:** Camera permission denied, the site is not served over HTTPS, or the browser does not support camera access.

**Solution:**
1. Allow camera access in the browser prompt or site settings.
2. Use HTTPS (Vercel provides it) or `localhost`.
3. Use Chrome on Android for best results.
4. Always fall back to manual code entry.

---

### T-15 - Map overlaps the phone bottom navigation

**Symptom:** On mobile, the barangay map covers the bottom buttons.

**Possible cause:** CSS stacking order. The documented layers are: map `z-[35]`, phone bottom navigation `z-[38]`, PIN controls `z-40`, drawers `z-50`.

**Solution:** Adjust the class of the offending element so the bottom navigation stays above the map.

---

### T-16 - Admin locked out by the PIN

**Symptom:** The PIN screen refuses input.

**Possible cause:** Five wrong attempts trigger a 30-second lockout; being in the background for five minutes triggers auto-lock.

**Solution:** Wait 30 seconds and retry the correct PIN. If the PIN is forgotten, sign in again with email and password (requires internet).

---

## 6.4 When to Escalate

Escalate to the developer/maintainer when:

- a migration fails on production and the error is not understood;
- data is missing or corrupted and the cause is unknown;
- RLS is suspected to be leaking data across accounts;
- the build fails and the error is in application code;
- a restore is needed;
- a suspected privacy or security breach occurred (also notify the DPO).

Include in the escalation: the exact screen, the error text, the time, the account role, browser and device, steps to reproduce, and screenshots **with personal data and secrets hidden**.

---

# 7. References

1. React documentation - <https://react.dev>
2. Vite documentation - <https://vitejs.dev>
3. Tailwind CSS documentation - <https://tailwindcss.com/docs>
4. React Router documentation - <https://reactrouter.com>
5. Supabase documentation - <https://supabase.com/docs>
6. Supabase Auth - <https://supabase.com/docs/guides/auth>
7. Supabase Row Level Security - <https://supabase.com/docs/guides/database/postgres/row-level-security>
8. Supabase Storage - <https://supabase.com/docs/guides/storage>
9. Supabase Realtime - <https://supabase.com/docs/guides/realtime>
10. Supabase Database Backups - <https://supabase.com/docs/guides/platform/backups>
11. PostgreSQL documentation (`pg_dump`, `pg_restore`) - <https://www.postgresql.org/docs/current/backup-dump.html>
12. Vercel documentation - <https://vercel.com/docs>
13. Vercel SPA rewrites - <https://vercel.com/guides/deploying-react-with-vercel>
14. MDN Web Docs - Progressive Web Apps - <https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps>
15. OWASP Application Security Verification Standard - <https://owasp.org/www-project-application-security-verification-standard/>
16. NIST SP 800-123, Guide to General Server Security - <https://csrc.nist.gov/pubs/sp/800/123/final>
17. Data Privacy Act of 2012 (RA 10173) - <https://www.privacy.gov.ph/data-privacy-act/>
18. National Privacy Commission - <https://www.privacy.gov.ph>
19. Git documentation - <https://git-scm.com/doc>
20. Docker/Node.js LTS releases - <https://nodejs.org/en/about/previous-releases>
21. BantayAyuda repository documentation: `README.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/USE_CASE_GUIDE.md`

---

# Appendix A - Route Map

**[Verified]** from `src/App.jsx`.

| Route | Screen | Access |
| --- | --- | --- |
| `/` | Landing page + public feed | Public |
| `/privacy` | Privacy notice | Public |
| `/reset-password` | Password reset | Public (email link target) |
| `/donor/login` | Donor login / register | Public |
| `/donor/dashboard` | Donor dashboard | Donor only |
| `/donor/status` | Distribution status | Public |
| `/beneficiary/login` | Household login | Public |
| `/beneficiary/register` | Household registration | Public |
| `/beneficiary/dashboard` | Household dashboard | Beneficiary only |
| `/beneficiary/history` | Aid history | Beneficiary only |
| `/admin/login` | Admin login / register | Public |
| `/admin/dashboard` | Overview | Admin only |
| `/admin/messages` | Messages inbox | Admin only |
| `/admin/batches` | Batch distribution | Admin only |
| `/admin/batches/individual` | Individual aid / registry | Admin only |
| `/admin/distribution` | Release aid | Admin only |
| `/admin/distribution-record` | Distribution record | Admin only |
| `/admin/aid-limits` | Aid limits | Admin only |
| `/admin/donations` | Donations | Admin only |
| `/admin/inventory` | Inventory | Admin only |
| `/admin/reports` | Reports | Admin only |
| `/admin/report-generator` | Report generator | Admin only |
| `/admin/ris` | Requisition and Issue Slips | Admin only |
| `/admin/archive` | Archive | Admin only |
| `/admin/news` | News | Admin only |
| `/admin/staff-profile` | Staff profile | Admin only |
| `/admin/manual` | Admin manual | Admin only |

---

# Appendix B - Database Migration Register

**[Verified]** from `supabase/migrations/`. Apply in this order (filename order).

| # | File | Purpose |
| --- | --- | --- |
| 1 | `20261105_return_distribution_stock.sql` | Returns stock when a distribution is archived |
| 2 | `20261109_archive_permanent_delete.sql` | Archive and permanent-delete helpers |
| 3 | `20261109_distribution_archive.sql` | Distribution archive columns |
| 4 | `20261112_beneficiary_comments.sql` | Beneficiary comments on flags |
| 5 | `20261113_donation_archive_public_feed.sql` | Archived donations leave the public feed |
| 6 | `20261128_admin_registration.sql` | Admin registration with the MSWDO code |
| 7 | `20261128_beneficiary_claims.sql` | Serial-number claim code and claim RLS |
| 8 | `20261128_beneficiary_last_seen.sql` | Admin-only last-login / inactivity view |
| 9 | `20261128_no_claim_stock_deduction.sql` | Removes claim stock deduction; repairs inventory |
| 10 | `20261128_portal_role_separation.sql` | Keeps the three portals separate |
| 11 | `20261128_private_donor_claim_visibility.sql` | Private donors show only the initial |
| 12 | `20261128_public_and_donor_privacy.sql` | Masks names in public/donor views |
| 13 | `20261130_beneficiary_username.sql` | Household username support |
| 14 | `20261130_inventory_expiration_date.sql` | Expiry date per inventory item |
| 15 | `20261201_verified_assigned_aid.sql` | Verified households, staff-assigned aid, QR release |
| 16 | `20261202_batch_management.sql` | Batches, batch donations, batch households |
| 17 | `20261203_beneficiary_transfer_deceased.sql` | Barangay transfer and deceased marking |
| 18 | `20261204_beneficiary_aid_limits.sql` | Household aid limits and guards |
| 19 | `20261205_donation_expiration_date.sql` | Expiry on donations |
| 20 | `20261206_notifications.sql` | Notifications table + realtime publication |
| 21 | `20261207_beneficiary_signup_household.sql` | Household row at signup |
| 22 | `20261208_admin_inbox.sql` | Admin inbox support |
| 23 | `20261209_donor_account_delete.sql` | Donor account deletion, keeping history |
| 24 | `20261210_donor_archive.sql` | Donor archive/restore |
| 25 | `20261211_news.sql` | News posts |
| 26 | `20261212_news_multiple_images.sql` | Multiple news images |
| 27 | `20261213_donation_recorded_notification.sql` | Donation-recorded notification |
| 28 | `20261214_inventory_realtime.sql` | Inventory realtime publication |
| 29 | `20261215_beneficiary_privacy_consent.sql` | Consent recording for households |
| 30 | `20261216_public_barangay_map.sql` | Public barangay map data |
| 31 | `20261217_household_name_check.sql` | Household name validation |

> Verify this register against the folder before deployment - the repository is authoritative and new migrations may have been added.

---

# Appendix C - Glossary

| Term | Meaning |
| --- | --- |
| **Anon key** | Public Supabase key shipped to the browser; limited by RLS |
| **Service role key** | Supabase key that bypasses RLS; server-side only, never in the frontend |
| **RLS (Row Level Security)** | PostgreSQL feature that limits which rows each user can read or change |
| **Policy** | An RLS rule attached to a table and an operation |
| **Migration** | A versioned SQL file that changes the database schema |
| **Idempotent** | Safe to run more than once with the same result |
| **PWA** | Progressive Web App - installable web app with offline caching |
| **Service worker** | Browser background script that caches files and enables offline use |
| **SPA** | Single Page Application - one `index.html` handles all routes |
| **Distribution** | One aid record: household, item, quantity, QR serial number |
| **Release** | Staff scanning the QR and confirming the aid was handed over (`released_at`) |
| **Batch** | A planned distribution event grouping donations and households |
| **Aid limit** | Maximum aid records per household per period |
| **Archive** | Reversible removal from live lists |
| **Delete forever** | Permanent deletion of an archived record |
| **PITR** | Point-in-Time Recovery - restore the database to any moment |
| **RPO / RTO** | Recovery Point Objective (acceptable data loss) / Recovery Time Objective (acceptable downtime) |
| **RA 10173** | Data Privacy Act of 2012 |
| **DPO** | Data Protection Officer |
| **MSWDO** | Municipal Social Welfare and Development Office |

---

# Appendix D - Open Items and Untested Procedures

This appendix is required by the project instructions: it clearly identifies what is proposed and has not yet been implemented or tested.

| # | Item | Status | Recommended action |
| --- | --- | --- | --- |
| 1 | Full backup and restore cycle (Section 5) | **[Proposed]** - documented, not yet executed | Perform one restore into a test project and record the result |
| 2 | Supabase backup availability for the current plan | To confirm | Check Project Settings -> Database -> Backups |
| 3 | Storage bucket scripted backup (rclone) | **[Proposed]** - untested | Test before relying on it |
| 4 | Written retention schedule | Missing | DPO to define retention periods per record type |
| 5 | Admin access audit trail | Not implemented | Consider an audit log table or Supabase audit logs |
| 6 | Breach-response procedure and named DPO | Missing | DPO to formalize |
| 7 | Donor signup consent step | Missing | Add a consent checkbox like the household registration |
| 8 | Blood-donation consent timestamp | Not stored (staff attestation only) | Consider a schema addition |
| 9 | Load test / capacity plan | Not measured | Run a load test before a major disaster season |
| 10 | Reports pagination and indexes | Not implemented | Improve if Reports becomes slow |
| 11 | Dependency updates | Not yet performed | Follow Section 4.2.2 each quarter |
| 12 | Screenshots in this manual | Placeholders | Capture from the running system before submission |
| 13 | Disaster-recovery rehearsal | Not done | Rehearse annually with the MSWDO |

---

# Appendix E - User Interface Design, Color System, and Layout Arrangement

**[Verified]** against `tailwind.config.js`, `src/index.css`, `src/App.jsx`, `AdminLayout.jsx`, `AdminDashboard.jsx`, `LandingPage.jsx`, `DonorDashboard.jsx`, `BeneficiaryDashboard.jsx`, the shared `src/components/ui/` components, and `src/lib/accent.js`.

This appendix records the visual language of BantayAyuda so that future maintainers keep the interfaces consistent. It covers the **60-30-10 color rule**, the **UI element inventory**, and the **arrangement of the interface** on desktop and on a phone.

## E.1 The 60-30-10 Color Rule

The 60-30-10 rule is a composition guideline: about **60% dominant**, **30% secondary**, and **10% accent** by visual area. The percentages are a design guideline, not a measured pixel count.

| Share | Role in BantayAyuda | Colors | Where it appears |
| --- | --- | --- | --- |
| **60% - Dominant** | Calm neutral canvas | Cream `#F5F4F0` and white `#FFFFFF` surfaces, with ink `#2C2C2A` text | Page background, cards, tables, forms, content panels |
| **30% - Secondary** | Brand structure | Navy `#0B2545` | Admin/donor/beneficiary sidebar, landing hero, footer, headings, brand text |
| **10% - Accent** | Action and state | Role accent: donor green, admin red, beneficiary blue | Primary buttons, active navigation, badges, focus rings, alerts, map pins, chart highlights |

### E.1.1 Why this mapping

- The large neutral area keeps long encoding forms and dense report tables readable for staff who work in the system all day.
- Navy is the common identity of the three portals, so the structure feels like one product.
- Only the role accent changes between portals. That gives each portal a clear identity without re-learning the layout.
- The accent stays at roughly 10%: it marks what can be tapped or what needs attention, and is never used as a large page background.

### E.1.2 The rule per portal

| Portal | 60% dominant | 30% secondary | 10% accent |
| --- | --- | --- | --- |
| Public landing | Cream page, white cards | Navy hero and footer | Donor green "Verified" pills, blue/green/teal stat-card top borders, map pins |
| Donor portal | Cream page, white cards | Navy sidebar and green-tinted banner | Donor green `#639922` (active nav `#4d7c0f`) |
| Beneficiary portal | Cream page, white cards | Navy sidebar | Beneficiary blue `#1D5FA8` by default (user-selectable) |
| Admin workspace | Mist `#EAF0F7` wash, white cards | Navy sidebar | Admin red `#A32D2D` (banner gradient `#501313` -> `#A32D2D`) |

> The beneficiary accent is a preference, not a fixed color. `src/lib/accent.js` offers Blue, Green, Teal, Violet, Rose, and Amber presets plus a custom hex. The choice is stored on the device (`bantayayuda-accent`) and exposed as `--beneficiary-*` CSS variables, so every blue-tinted element follows it.

### E.1.3 How the 10% is spent

The accent share is shared by several small elements, which is why it never dominates:

| Use | Example |
| --- | --- |
| Primary action | "Record donation", "Give this aid & confirm release", "Save" |
| Active navigation | Filled accent pill in the sidebar or bottom nav |
| Status | Verified (green), pending (amber), rejected (red), in transit (blue) |
| Attention | Low-stock, expiring-soon, and warning notices |
| Data identity | Category chips, map pins, chart bars |

Semantic colors sit inside the 10%: warning amber (`#FAEEDA` background, `#F3DFB0` border, `#6B4E12` text), success green, error red, and information blue.

## E.2 Color Tokens

### E.2.1 Neutral base

| Token | Value | Use |
| --- | --- | --- |
| `cream` | `#F5F4F0` | Page background |
| `white` | `#FFFFFF` | Cards, forms, bottom navigation |
| `ink` | `#2C2C2A` | Primary text |
| `muted` | `#5F5E5A` | Secondary text |
| `faint` | `#888780` | Captions, hints, inactive navigation |
| `line` | `#EDEBE4` | Standard border |
| `line-soft` | `#F1EFE8` | Dividers, table headers, subtle fills |

### E.2.2 Brand and role accents

| Token | Value | Use |
| --- | --- | --- |
| `navy` | `#0B2545` | Sidebar, hero, footer, brand |
| `donor` | `#639922` (dark `#3B6D11`, light `#EAF3DE`) | Donor actions and badges |
| `admin` | `#A32D2D` (dark `#501313`, light `#FCEBEB`) | Admin banner, active nav, admin actions |
| `beneficiary` | `#1D5FA8` default (dark `#174A83`, light `#E4EDF6`, border `#C6DAF0`) | Beneficiary actions, active nav, QR panel |
| `warn` | bg `#FAEEDA`, border `#F3DFB0`, text `#6B4E12` | Pending and expiry notices |

The PWA manifest uses theme colour `#A32D2D` and background `#FFFFFF`.

### E.2.3 Category and semantic tones

Category chips and charts read CSS variables (`--cat-*`) so they can swap with the theme: food (amber), hygiene (blue), medical (red), clothing (violet), shelter (green), education (teal), plus six alternate tones and a neutral tone. Summary tones are `--tone-blue`, `--tone-green`, `--tone-teal`, `--tone-red`, `--tone-amber`, `--tone-navy`, and `--tone-gray`.

### E.2.4 Dark theme

| Token | Light | Dark |
| --- | --- | --- |
| Page | `#F5F4F0` | `#0B1220` |
| Card | `#FFFFFF` | `#111A2B` |
| Muted surface | `#FAF9F6` | `#16233A` |
| Border | `#EDEBE4` | `#26344A` |
| Text | `#2C2C2A` | `#E6EDF6` |

Dark mode is a `.dark` class on `<html>`. The theme is stored per account (`bantayayuda-theme:<userId>`) and applied only while a portal layout is mounted (`PortalThemeScope` for donor/beneficiary, `AdminLayout` for admin). Public pages never mount a dark scope.

## E.3 Typography, Shape, and Spacing

| Token | Value | Use |
| --- | --- | --- |
| Font family | `"Segoe UI", Arial, Helvetica, sans-serif` | Whole application |
| Hero heading | `text-3xl` -> `text-5xl` | Public landing |
| Page/banner title | `text-lg` -> `text-xl` | Admin and portal banners |
| Section heading | `text-base` -> `text-xl` | Card and section titles |
| Body | `text-sm` / `text-xs` | Forms, tables, descriptions |
| Micro label | `text-[9px]` to `text-[11px]`, bold, uppercase, wide tracking | Badges, sidebar groups, stat labels |
| Card radius | `14px` (`rounded-card`) | Cards and banners |
| Control radius | `8px` (`rounded-lg`) | Inputs and buttons |
| Pill radius | Full | Badges, status chips, "Administrator" tag |
| Icon tile | `rounded-xl` / `rounded-2xl` | Navigation icons, banner icons |
| Card shadow | `0 2px 6px rgba(0,0,0,0.08)` | Cards |
| Banner shadow | `0 4px 14px rgba(0,0,0,0.20)` | Role-gradient banners |
| Content width | `max-w-5xl` (1024 px) | Every portal's main column |
| Page gutter | `px-3` phone, `px-4` desktop | Main column |
| Phone bottom clearance | `pb-28` | Content above the fixed bottom nav |

## E.4 UI Element Inventory

| Element | Appearance | Where used |
| --- | --- | --- |
| Seal + wordmark | `bantayayuda-seal.png` with "BantayAyuda / Manolo Fortich" | Landing hero, sidebars, footer |
| Hero | Navy gradient panel with soft colour orbs | Landing page |
| Primary CTA | White button with navy text, arrow icon | "I want to donate" |
| Secondary CTA | Transparent button with white border | "I'm a beneficiary" |
| Staff access link | Small outlined pill with shield icon | Landing hero top-right |
| Trust chips | Icon + short label, white/75 text | "Every release QR-confirmed", "All 22 barangays", "Donor privacy protected" |
| Stat tiles | White cards, large number, small label, coloured top border (4 px) | Landing, admin overview, donor overview |
| Role banner | Gradient card (red admin, green-to-navy donor, accent beneficiary) with avatar/icon, title, actions | Every portal home |
| Sidebar | Navy panel, grouped labels, icon + label rows, filled active row | Desktop (>= 1024 px) |
| Bottom navigation | Fixed white/95 bar, blur, 4 destination tabs + Menu | Phone (< 1024 px) |
| Drawer | Full-height navy sidebar sliding over a black/40 backdrop (`z-50`) | Phone admin menu |
| Card | White, 14 px radius, soft shadow | All content |
| Badge / pill | Rounded-full, 10 px uppercase bold | Status, category, role |
| Button | Full-width, 4 variants: donor, admin, beneficiary, neutral | Forms and dialogs |
| Text input | `.input-base`: white, slate border, accent focus ring | All forms |
| Password input | Input + show/hide control + strength checklist | Registration and login |
| Select / textarea | Same border and focus treatment as inputs | Forms |
| Checkbox / consent panel | Tinted notice box + required checkbox | Privacy consent, blood donation |
| Tabs | Group tabs under one sidebar destination | Aid group (Batch, Individual, Release, Record, Limits) |
| Table / list row | Bordered rows, hover fill, stacks into cards on phones | Reports, registry, distribution record |
| Empty state | Dashed border box with short message | "No public donations yet" |
| Map | Leaflet frame with barangay labels and pins, 240 px tall on phones | Landing, admin, donor |
| News carousel | One frame per photo, auto-advance, looping | Donor dashboard, admin overview |
| QR display | `qrcode.react` code + readable serial number | Beneficiary "My aid & QR" |
| QR scanner | Camera field + manual code entry fallback | Staff release aid |
| Notification bell | Bell with unread count; dark or light tone | Portal banners, admin inbox |
| Toast | Fixed top banner, green/red, `role="status"` | Save and error feedback |
| Dialog | Centred white card over black/50, `aria-modal` | Logout and destructive confirmations |
| Offline pill | Connection state and queued-write count | Admin layout |
| PIN gate | Numeric PIN pad over the workspace | Admin device lock |
| Theme toggle | Light/dark switch | Portal settings and admin |
| Accent picker | Six presets + custom colour | Beneficiary appearance settings |
| Avatar | Photo, preset, or initials | Donor banner, profile |
| Charts | Bars and summary blocks using `--chart-bar-*` | Reports and insights |
| Print area | A4 print styles, hides surrounding UI | Reports, RIS, distribution record |

**[Screenshot]** Figure E-1. Landing page (desktop and phone).
**[Screenshot]** Figure E-2. Admin overview with sidebar and red banner.
**[Screenshot]** Figure E-3. Beneficiary "My aid & QR" panel.
**[Screenshot]** Figure E-4. Donor dashboard in dark mode.

## E.5 Layout Arrangement

### E.5.1 Shared arrangement rules

- **Mobile first.** The phone layout is the baseline; the desktop sidebar is an enhancement at `lg` (1024 px).
- **One main column.** Content is centred at `max-w-5xl` with `px-3` / `px-4` gutters.
- **Sidebar or bottom bar, never both.** At `lg` and up the navy sidebar is shown; below `lg` the bottom navigation is shown.
- **Phone bottom clearance.** Main content uses `pb-28` so the fixed navigation never covers the last row.
- **Safe areas.** The bottom navigation pads with `env(safe-area-inset-bottom)` for iPhone home indicators.
- **Banner first.** Each portal home opens with a role-gradient banner (title, identity, primary actions), then stat cards, then working content.

### E.5.2 Public landing page

```text
+--------------------------------------------------------------+
|  [seal] BantayAyuda                    [ Staff access ]       |  navy hero
|  Track relief goods.                                          |
|  See where donations go.                                      |
|  [ I want to donate -> ]  [ I'm a beneficiary ]                |
|  * QR-confirmed   * 22 barangays   * Donor privacy             |
+--------------------------------------------------------------+
|                  [ stat ] [ stat ] [ stat ] [ stat ]          |  overlapping cards
|  How a donation reaches a family                              |
|  [ 1 recorded ] [ 2 verified ] [ 3 assigned ] [ 4 released ]   |
|  Happening now                                                |
|  +--------------------------------+  +---------------------+  |
|  | Recent donations          live |  | Coverage map        |  |
|  | [ donation row ]              |  |   22 barangays      |  |
|  | [ donation row ]              |  |                     |  |
|  +--------------------------------+  +---------------------+  |
|  footer: seal | quick links | contact                          |  navy
+--------------------------------------------------------------+
```

On a phone the stat tiles wrap 2 x 2, the feed and map stack vertically, and the hero calls to action become full-width stacked buttons.

### E.5.3 Admin workspace - desktop

```text
+------------+---------------------------------------------------+
| BantayAyuda|  [ red banner: title, description, bell, actions ] |
| Manolo F.  |  [ stat ] [ stat ] [ stat ] [ stat ]                |
|  Overview  |  [ barangay aid map ]  [ news carousel ]           |
|  Aid       |  [ stock alerts ]      [ recent activity ]         |
|  Donations |                                                    |
|  Inventory |                                                    |
|  Reports   |                                                    |
|  Account   |                                                    |
|  [Admin]   |                                                    |
|  Log out   |                                                    |
+------------+---------------------------------------------------+
   256 px                    max-w-5xl, px-4
   (72 px when collapsed)
```

Sidebar order: Overview; Aid; Donations & stock; Reports; Account; role tag; Log out; collapse control.

### E.5.4 Admin workspace - phone

```text
+---------------------------+
| [ red banner ]            |
| [ stat ] [ stat ]         |
| [ stat ] [ stat ]         |
| working content ...       |
|                           |
+---------------------------+
| Overview  Aid  Donations  |
| Reports   Menu            |   fixed, z-[38]
+---------------------------+
```

The `Menu` button opens the full navy drawer. There is no top bar on phones.

### E.5.5 Donor portal

```text
Desktop: [ navy sidebar ] + [ content: banner, 4 stat cards, news,
          my donations, distribution status, messages, profile ]
Phone:   [ banner ] [ stat cards 2 x 2 ] [ content ]
         [ bottom navigation: Overview | Donations | News | Profile ... ]
```

The donor banner is a green-to-navy gradient; the donor sidebar's active row uses the darker green `#4d7c0f`.

### E.5.6 Beneficiary portal

```text
Desktop: [ navy sidebar fixed 256 px ] + [ content max-w-5xl ]
         Overview | Aid history | My aid & QR | Settings | Help
Phone:   [ content ] + [ floating "My aid QR" button, bottom-20 right-4 ]
         + [ bottom navigation: Overview | History | Settings | Help ]
```

The floating QR button and the bottom navigation are hidden at `lg`. The beneficiary accent applies to the active navigation, buttons, QR panel, and badges.

### E.5.7 Login and registration pages

All four entry points (`/donor/login`, `/beneficiary/login`, `/beneficiary/register`, `/admin/login`) share one pattern: a centred card over a soft animated background with floating blobs (disabled under `prefers-reduced-motion`), the portal accent on the submit button, and inline validation messages. `/admin/login` adds the Register form gated by the MSWDO code; `/admin/*` after login adds the PIN gate.

## E.6 Responsive Behaviour

Tailwind's default breakpoints apply: `sm` 640 px, `md` 768 px, `lg` 1024 px.

| Area | Phone | Tablet | Desktop |
| --- | --- | --- | --- |
| Navigation | Bottom bar + drawer | Bottom bar + drawer | Navy sidebar |
| Content width | Full, `px-3` | Full, `px-4` | `max-w-5xl` centred |
| Stat cards | 2 columns | 2 columns | 4 columns |
| Feed + map | Stacked | Stacked | 3/5 + 2/5 columns |
| Forms | 1 column | 1-2 columns | 2 columns where related |
| Map height | 240 px | 300 px | 300 px |
| Tables | Card stack / horizontal scroll | Mixed | Full rows |
| Banner actions | Wrap below the title | Inline | Inline, right aligned |

Two phone-specific rules are built into the CSS: form controls are forced to 16 px on iOS to stop the page from zooming on focus, and wide media is capped at `max-width: 100%` so a page never scrolls sideways.

## E.7 Interaction States and Accessibility

| State | Treatment |
| --- | --- |
| Hover | Slight lift (`-translate-y-0.5`), shadow increase, or a 10% tint fill |
| Focus | Visible accent ring (`ring-2`, 20% accent) |
| Active navigation | Filled accent row/pill with white text, `aria-current="page"` |
| Disabled | 50% opacity, not-allowed cursor |
| Loading | "Loading…" text or refreshing label; no layout jump |
| Success / error | Green or red toast with `role="status"` |
| Dialog | Black/50 backdrop, centred card, `aria-modal="true"`, labelled title |
| Motion | Transform/opacity only; disabled under `prefers-reduced-motion` |
| Tap | `-webkit-tap-highlight-color: transparent`; large touch targets |

## E.8 Design Rules to Preserve

1. **Role colour matches the portal:** donor green, beneficiary blue, admin red. Never reuse one portal's accent in another portal.
2. **Navy is structure, accent is action.** Do not paint a large surface with the 10% accent.
3. **Keep the 60% neutral.** New screens should sit on cream/white, not on a coloured background.
4. **Keep the 30% consistent.** Sidebars, heroes, and footers use navy.
5. **Text contrast:** ink on cream/white; white on navy and on dark accent shades.
6. **Cards are white (or the dark card surface)** with the 14 px radius and soft shadow.
7. **Category and tone colours come from CSS variables** so dark mode can swap them.
8. **Icons are inline SVG** with a 2 px stroke; no icon library is installed.
9. **Stacking order:** map `z-[35]` < phone bottom navigation `z-[38]` < PIN controls `z-40` < drawer/dialog `z-50` < toast `z-[60]` < logout dialog `z-[70]`.
10. **Public pages stay light;** dark mode only applies inside a signed-in portal.
11. **Respect reduced motion** and safe-area insets.
12. **Every destructive action is confirmed** in a dialog before it runs.

---

*End of manual.*
