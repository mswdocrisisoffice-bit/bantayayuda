import { Link } from 'react-router-dom'
import Card from '../components/ui/Card.jsx'
import { PRIVACY_EFFECTIVE_DATE, PRIVACY_VERSION } from '../lib/privacy.js'

function Section({ title, children }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-sm font-bold text-ink">{title}</h2>
      <div className="mt-2 space-y-2 text-xs leading-relaxed text-muted">{children}</div>
    </Card>
  )
}

function List({ children }) {
  return <ul className="list-disc space-y-1 pl-5">{children}</ul>
}

export default function PrivacyNotice() {
  return (
    <div className="min-h-screen bg-cream pb-12">
      <div className="bg-navy px-4 py-10 text-white">
        <div className="mx-auto max-w-3xl">
          <p className="text-[11px] font-bold uppercase tracking-widest text-white/60">
            BantayAyuda · Manolo Fortich
          </p>
          <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Data Privacy Notice</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/70">
            How the MSWDO handles your personal information under the Data Privacy Act of 2012
            (RA 10173).
          </p>
          <p className="mt-3 text-[11px] text-white/50">
            Version {PRIVACY_VERSION} · Effective {PRIVACY_EFFECTIVE_DATE}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-3 px-4 pt-6">
        <Section title="Who processes your data">
          <p>
            The Municipal Social Welfare and Development Office (MSWDO) of Manolo Fortich, Bukidnon,
            operates the BantayAyuda system. The MSWDO decides what personal data is collected and
            why, and is responsible for keeping it safe.
          </p>
        </Section>

        <Section title="What we collect">
          <p><b className="text-ink">Beneficiaries (households):</b></p>
          <List>
            <li>Household head name (last, first, middle), username, and email address.</li>
            <li>Barangay, permanent address, and contact number.</li>
            <li>Household size and family members (name, relation, age, sex).</li>
            <li>4Ps membership, which is <b className="text-ink">sensitive personal information</b>.</li>
            <li>Aid records: assigned items, quantities, QR serial numbers, and claim/release dates.</li>
          </List>
          <p className="pt-2"><b className="text-ink">Donors:</b></p>
          <List>
            <li>Name, email, username, and profile photo if uploaded.</li>
            <li>Donation details: item, category, quantity, unit, barangay, and date.</li>
            <li>
              Blood and health-related donations, which are{' '}
              <b className="text-ink">sensitive personal information</b>.
            </li>
          </List>
          <p>
            We do not collect date of birth, and we do not use electronic signatures. Household
            claims are verified with a QR code instead.
          </p>
        </Section>

        <Section title="Why we use it">
          <List>
            <li>To register households and confirm who is eligible for aid.</li>
            <li>To assign, release, and record aid and prevent duplicate or fraudulent claims.</li>
            <li>To prepare reports for the MSWDO, the LGU, and the DSWD.</li>
            <li>To contact you when aid is available or when your record needs correction.</li>
          </List>
          <p>
            We process your data because you consented, and where the law requires it, to carry out
            the MSWDO's public service and record-keeping duties.
          </p>
        </Section>

        <Section title="Sensitive personal information">
          <p>
            4Ps membership and blood/health donation details are treated as sensitive personal
            information. They are visible only to authorized MSWDO staff, never on public pages,
            and blood/health donation entries require the donor's explicit consent before they are
            recorded.
          </p>
        </Section>

        <Section title="How we protect it">
          <List>
            <li>Data is stored in the BantayAyuda database (Supabase) with row-level security.</li>
            <li>Donor, beneficiary, and admin portals are separated, so one account cannot read another portal's data.</li>
            <li>Public pages show only masked details: first name of a household head, or a donor's initial.</li>
            <li>Passwords are handled by Supabase Auth and are never stored in plain text.</li>
            <li>Only authorized MSWDO staff can open full records.</li>
          </List>
        </Section>

        <Section title="Who we share it with">
          <p>
            We do not sell your data. Only authorized MSWDO staff can access it. Reports may be
            shared with the LGU or DSWD as required by law. We may disclose data to competent
            authorities when the law requires it.
          </p>
        </Section>

        <Section title="How long we keep it">
          <p>
            We keep your record while your household or donor account is active and for as long as
            the MSWDO must keep aid and financial records. Old records are archived rather than
            deleted immediately. When you ask us to erase your data, we remove or anonymize it
            unless the law requires us to keep it.
          </p>
        </Section>

        <Section title="Your rights">
          <List>
            <li>To be informed and to access the data we hold about you.</li>
            <li>To correct anything that is wrong.</li>
            <li>To object to how we use it.</li>
            <li>To ask us to erase or block it.</li>
            <li>To receive a copy of it (portability).</li>
            <li>To complain to the National Privacy Commission (NPC).</li>
          </List>
          <p>
            In your dashboard, open <b className="text-ink">Settings → Privacy</b> to download your
            data or send a request to the MSWDO. You can also visit your barangay office or the
            MSWDO.
          </p>
        </Section>

        <Section title="If something goes wrong">
          <p>
            If you think your data was leaked, misused, or shared without consent, tell the MSWDO
            Data Protection Officer or your barangay office right away. You may also report it to
            the National Privacy Commission.
          </p>
        </Section>

        <Section title="Changes to this notice">
          <p>
            When this notice changes we update its version and date. If the change affects how we
            use your data, we will ask for your consent again at your next sign-in.
          </p>
        </Section>

        <div className="pt-2 text-center">
          <Link to="/" className="text-xs font-semibold text-beneficiary-dark hover:underline">
            ← Back to home
          </Link>
        </div>
      </div>
    </div>
  )
}
