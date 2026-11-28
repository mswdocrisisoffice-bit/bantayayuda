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
│   ├── admin/                   # login, dashboard, donations/registry/review tabs
│   └── beneficiary/             # register, claim form, dashboard, aid history
├── components/
│   ├── ui/                      # Button, Card, Badge, PasswordInput
│   ├── ClaimQr.jsx              # QR + claim code shown to staff
│   └── QrScanField.jsx          # camera/manual claim-code lookup
├── lib/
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
- Beneficiaries self-register from the beneficiary login page and file their
  own claim in **Dashboard → Record distribution**: item, donor/source, quantity,
  and a generated QR code. There is no e-signature step.
- A private donation can be enabled by an admin from **Reports → Donor registry
  tab → Private donor list**. The donor list and private donor list sit side by
  side. Enabled donors appear in the claim picker and staff review with only
  the first letter of the name; the full name stays in the admin donation record.
- Claims are saved as `pending`. Staff only **Review distributions**: scan or
  type the claim code, then Approve (`confirmed`) or Reject (`rejected`).
  The claim code is also the record's `serial_number`; the QR encodes
  `BANTAYAYUDA-CLAIM:<code>`.
- Claims saved while offline are queued on the device and appear in staff
  review after the beneficiary's device syncs.
- The barangay aid map (`AdminDashboard.jsx`) is a placeholder — plug in your
  SVG/GeoJSON map of the 22 barangays where indicated.
- Admin accounts should be created directly in Supabase (Auth → Users) with
  `role: admin` set in `profiles`, not through public self-registration.
