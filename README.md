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
  own claim in **Dashboard → Record distribution**: item, quantity, and a
  generated QR code. There is no e-signature step.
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
