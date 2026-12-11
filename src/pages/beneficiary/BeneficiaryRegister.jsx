import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import Button from '../../components/ui/Button.jsx'
import PasswordInput from '../../components/ui/PasswordInput.jsx'
import PasswordChecklist, { isStrongPassword } from '../../components/ui/PasswordChecklist.jsx'
import { RELATIONS, SEX_OPTIONS } from '../../lib/familyOptions.js'
import { supabase } from '../../lib/supabase.js'
import { PRIVACY_VERSION } from '../../lib/privacy.js'
import { rememberRole, watchEmailConfirmation } from '../../lib/portalRole.js'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}
const icons = {
  beneficiary: <><path d="M9 21H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 12v7a2 2 0 0 1-2 2h-4" /><path d="M9 21v-6h6v6" /></>,
  pin: <><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  lock: <><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
}

const BARANGAYS = [
  'Alae', 'Damilag', 'Dahilayan', 'Dicklum', 'Guilang-guilang', 'Kalugmanan',
  'Lindaban', 'Lingion', 'Lunocan', 'Maluko', 'Mambatangan', 'Mampayag',
  'Minsuro', 'San Miguel', 'Sankanan', 'Santiago', 'Sinaad', 'Tankulan',
  'Ticala', 'Mantibugao', 'Agusan Canyon', 'Sampiano',
]

const emptyMember = { name: '', relation: '', age: '', sex: '', occupation: '' }

export default function BeneficiaryRegister() {
  const [form, setForm] = useState({
    lastName: '',
    firstName: '',
    middleName: '',
    barangay: BARANGAYS[0],
    permanentAddress: '',
    householdSize: '',
    contactNumber: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    is4Ps: false,
    privacyConsent: false,
  })
  const [familyMembers, setFamilyMembers] = useState([{ ...emptyMember }])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('')
  const [resendBusy, setResendBusy] = useState(false)
  const stopWatching = useRef(null)
  const navigate = useNavigate()

  useEffect(() => () => stopWatching.current?.(), [])

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function updateMember(index, field, value) {
    setFamilyMembers((rows) => rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)))
  }

  function addMemberRow() {
    setFamilyMembers((rows) => [...rows, { ...emptyMember }])
  }

  function removeMemberRow(index) {
    setFamilyMembers((rows) => rows.filter((_, i) => i !== index))
  }

  async function resendConfirmation() {
    if (!unconfirmedEmail) return
    setResendBusy(true)
    setError('')
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: unconfirmedEmail,
      options: { emailRedirectTo: `${window.location.origin}/beneficiary/dashboard` },
    })
    setResendBusy(false)
    if (resendError) {
      setError(resendError.message)
      return
    }
    setNotice('Confirmation email sent again. Check your inbox and spam folder.')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    stopWatching.current?.()
    stopWatching.current = null
    setError('')
    setNotice('')

    if (!isStrongPassword(form.password)) {
      setError('Password is not strong enough yet. Meet every item on the checklist below.')
      return
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match. Check both password fields.')
      return
    }
    if (form.username.trim() && form.username.trim().length < 3) {
      setError('Username must be at least 3 characters.')
      return
    }
    if (!form.privacyConsent) {
      setError('Please read and accept the Data Privacy Notice before registering.')
      return
    }

    const householdHead = [form.lastName, form.firstName, form.middleName].filter(Boolean).join(', ')

    // One household per name per barangay. The check runs in the database
    // because a registering user cannot read other households directly.
    const { data: nameTaken, error: nameCheckError } = await supabase.rpc('household_name_exists', {
      p_name: householdHead,
      p_barangay: form.barangay,
    })
    if (!nameCheckError && nameTaken) {
      setError(
        `A household named "${householdHead}" is already registered in Brgy. ${form.barangay}. ` +
          'If this is the same person, log in instead of creating a new account. ' +
          'If it is a different person with the same name, add your middle name or contact the MSWDO.'
      )
      return
    }

    setLoading(true)
    const familyPayload = familyMembers
      .map((m) => ({
        name: m.name.trim(),
        relation: m.relation.trim(),
        age: m.age === '' ? '' : Number(m.age),
        sex: m.sex,
      }))
      .filter((m) => m.name)

    const row = {
      id: null,
      household_head: householdHead,
      last_name: form.lastName,
      first_name: form.firstName,
      middle_name: form.middleName,
      barangay: form.barangay,
      permanent_address: form.permanentAddress,
      household_size: Number(form.householdSize) || 1,
      contact_number: form.contactNumber,
      is_4ps_beneficiary: form.is4Ps,
      family_members: familyPayload,
    }

    const { data, error: authError } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/beneficiary/dashboard`,
        // All household details travel with the sign-up. The database trigger
        // saves them as the beneficiaries row even when email confirmation is
        // on and Supabase does not return a session yet.
        data: {
          role: 'beneficiary',
          username: form.username.trim() || null,
          full_name: householdHead,
          household_head: householdHead,
          last_name: form.lastName.trim(),
          first_name: form.firstName.trim(),
          middle_name: form.middleName.trim(),
          barangay: form.barangay,
          permanent_address: form.permanentAddress.trim(),
          household_size: Number(form.householdSize) || 1,
          contact_number: form.contactNumber.trim(),
          is_4ps_beneficiary: form.is4Ps,
          family_members: familyPayload,
          privacy_consent: true,
          privacy_consent_at: new Date().toISOString(),
          privacy_consent_version: PRIVACY_VERSION,
        },
      },
    })

    if (authError) {
      setLoading(false)
      setError(authError.message)
      return
    }

    if (data?.user?.id) {
      row.id = data.user.id
      rememberRole(data.user.id, 'beneficiary')
    }

    // Save the household row now when there is a session. When email
    // confirmation is on there is no session and the database trigger has
    // already created the row from the metadata above; the insert would only
    // report a duplicate, so skip it.
    if (data?.session && row.id) {
      let { error: dbError } = await supabase
        .from('beneficiaries')
        .insert({ ...row, username: form.username.trim() || null })

      // Column not added in Supabase yet — the signup metadata still keeps the
      // username, so retry without the database column.
      if (dbError?.code === '42703') {
        ;({ error: dbError } = await supabase.from('beneficiaries').insert(row))
      }

      // 23505 = the sign-up trigger already saved the same household.
      if (dbError && dbError.code !== '23505') {
        setLoading(false)
        setError(dbError.message)
        return
      }
    }

    setLoading(false)

    if (!data?.session) {
      setUnconfirmedEmail(form.email)
      setNotice(
        'Account and household details saved. Check your email and click the confirmation link, then log in. Your details will already be there — no need to fill them in again.'
      )
      stopWatching.current = watchEmailConfirmation({
        email: form.email,
        password: form.password,
        role: 'beneficiary',
        onSignedIn: () => navigate('/beneficiary/dashboard'),
      })
      return
    }

    navigate('/beneficiary/dashboard')
  }

  const inputClass = "w-full rounded-lg border border-line bg-white px-4 py-3 text-sm outline-none focus:border-beneficiary"
  // The register button stays locked until the checklist is complete and
  // both password fields match, so a weak password can never be submitted.
  const canSubmit = isStrongPassword(form.password) && form.password === form.confirmPassword && form.privacyConsent

  return (
    <div className="role-beneficiary min-h-screen bg-cream pb-10">
      <div className="bg-navy px-4 py-8 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-beneficiary-light text-beneficiary-dark">
            <Icon path={icons.beneficiary} className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold">Register beneficiary household</h1>
            <p className="text-sm text-white/60">This creates your household's profile in the barangay registry</p>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 pt-6">
        <Card className="border-2 border-beneficiary-border p-8">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-beneficiary-dark">
              <Icon path={icons.beneficiary} className="h-4 w-4" />
              Household head
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">Last name</span>
                <input
                  required
                  value={form.lastName}
                  onChange={(e) => update('lastName', e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">First name</span>
                <input
                  required
                  value={form.firstName}
                  onChange={(e) => update('firstName', e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">
                  Middle name <span className="font-normal text-faint">(optional)</span>
                </span>
                <input
                  value={form.middleName}
                  onChange={(e) => update('middleName', e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>

            <div className="mb-1 mt-4 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-beneficiary-dark">
              <Icon path={icons.pin} className="h-4 w-4" />
              Location
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Barangay</span>
              <select
                value={form.barangay}
                onChange={(e) => update('barangay', e.target.value)}
                className={inputClass}
              >
                {BARANGAYS.map((b) => (
                  <option key={b} value={b}>
                    Brgy. {b}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Permanent address</span>
              <input
                value={form.permanentAddress}
                onChange={(e) => update('permanentAddress', e.target.value)}
                className={inputClass}
              />
              <span className="mt-1 block text-[11px] text-faint">House/Block/Lot No., Street, Purok</span>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">Household size</span>
                <input
                  required
                  type="number"
                  min="1"
                  value={form.householdSize}
                  onChange={(e) => update('householdSize', e.target.value)}
                  className={inputClass}
                />
                <span className="mt-1 block text-[11px] text-faint">Number of members</span>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">Contact number</span>
                <input
                  required
                  value={form.contactNumber}
                  onChange={(e) => update('contactNumber', e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={form.is4Ps} onChange={(e) => update('is4Ps', e.target.checked)} />
              We are a 4Ps beneficiary household
            </label>

            <div className="rounded-lg border border-line bg-white p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-beneficiary-dark">
                  <Icon path={icons.users} className="h-4 w-4" />
                  Family members (optional)
                </span>
                <button type="button" onClick={addMemberRow} className="text-xs font-semibold text-beneficiary-dark hover:underline">
                  + Add member
                </button>
              </div>
              <div className="space-y-3">
                {familyMembers.map((m, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label className="col-span-2 block sm:col-span-2">
                      <span className="mb-1 block text-[10px] font-semibold text-faint">Name</span>
                      <input
                        value={m.name}
                        onChange={(e) => updateMember(i, 'name', e.target.value)}
                        className="w-full rounded border border-line px-2 py-1.5 text-xs outline-none focus:border-beneficiary"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-semibold text-faint">Relation</span>
                      <input
                        list="relation-options"
                        value={m.relation}
                        onChange={(e) => updateMember(i, 'relation', e.target.value)}
                        className="w-full rounded border border-line px-2 py-1.5 text-xs outline-none focus:border-beneficiary"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-semibold text-faint">Age</span>
                      <input
                        value={m.age}
                        onChange={(e) => updateMember(i, 'age', e.target.value)}
                        className="w-full rounded border border-line px-2 py-1.5 text-xs outline-none focus:border-beneficiary"
                      />
                    </label>
                    <div className="col-span-2 flex items-end gap-1 sm:col-span-1">
                      <label className="block w-full">
                        <span className="mb-1 block text-[10px] font-semibold text-faint">Sex</span>
                        <select
                          value={m.sex}
                          onChange={(e) => updateMember(i, 'sex', e.target.value)}
                          className="w-full rounded border border-line px-2 py-1.5 text-xs outline-none focus:border-beneficiary"
                        >
                          <option value="">Select sex</option>
                          {SEX_OPTIONS.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </label>
                      {familyMembers.length > 1 && (
                        <button type="button" onClick={() => removeMemberRow(i)} className="mb-1 px-1 text-admin">✕</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <datalist id="relation-options">
                {RELATIONS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            <div className="mb-1 mt-4 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-beneficiary-dark">
              <Icon path={icons.lock} className="h-4 w-4" />
              Account
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Username</span>
              <input
                value={form.username}
                onChange={(e) => update('username', e.target.value)}
                maxLength={30}
                className={inputClass}
              />
              <span className="mt-1 block text-[11px] text-faint">Shown on your dashboard</span>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Email address</span>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                className={inputClass}
              />
            </label>

            <div>
              <span className="mb-1 block text-xs font-semibold text-muted">Create a password</span>
              <PasswordChecklist password={form.password} accent="#185FA5" className="mb-2" />
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                label="Create a password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold text-muted">Confirm password</span>
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                label="Confirm your password"
                value={form.confirmPassword}
                onChange={(e) => update('confirmPassword', e.target.value)}
                className={inputClass}
              />
              {form.confirmPassword && form.password !== form.confirmPassword && (
                <p className="mt-1 text-[11px] font-semibold text-admin">Passwords do not match.</p>
              )}
            </div>
            <p className="text-[11px] text-faint">
              Tap the eye icon to view what you typed before registering. Both passwords must match.
            </p>

            {error && <p className="text-xs font-semibold text-admin">{error}</p>}
            {notice && (
              <p className="rounded-lg border border-beneficiary-border bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">
                {notice}
              </p>
            )}
            {unconfirmedEmail && (
              <button
                type="button"
                onClick={resendConfirmation}
                disabled={resendBusy}
                className="w-full rounded-lg border border-beneficiary-border bg-white px-4 py-2 text-xs font-bold text-beneficiary-dark hover:bg-beneficiary-light disabled:opacity-60"
              >
                {resendBusy ? 'Sending…' : 'Resend confirmation email'}
              </button>
            )}

            <label className="flex items-start gap-2 rounded-lg border border-line bg-white px-3 py-2.5 text-xs text-muted">
              <input
                type="checkbox"
                required
                checked={form.privacyConsent}
                onChange={(e) => update('privacyConsent', e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                I have read and accept the{' '}
                <Link
                  to="/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-beneficiary-dark hover:underline"
                >
                  Data Privacy Notice
                </Link>
                . I consent to the MSWDO collecting and processing my household&apos;s personal
                information for aid registration and distribution under RA 10173.
              </span>
            </label>

            <Button type="submit" variant="beneficiary" disabled={loading || !canSubmit}>
              {loading ? 'Please wait…' : 'Register household'}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-muted">
            Already have an account?{' '}
            <Link to="/beneficiary/login" className="font-bold text-beneficiary-dark hover:underline">
              Log in
            </Link>
          </p>
          <Link to="/" className="mt-3 block text-center text-xs text-faint">
            ← Back to home
          </Link>
        </Card>
      </div>
    </div>
  )
}