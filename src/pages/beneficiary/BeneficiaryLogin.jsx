import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import AuthLayout from '../../components/AuthLayout.jsx'
import Button from '../../components/ui/Button.jsx'
import PasswordInput from '../../components/ui/PasswordInput.jsx'
import { signInToPortal } from '../../lib/portalRole.js'
import { supabase } from '../../lib/supabase.js'

const inputClass =
  'w-full rounded-lg border border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-beneficiary focus:ring-2 focus:ring-beneficiary/15'

export default function BeneficiaryLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('')
  const [resendBusy, setResendBusy] = useState(false)
  const navigate = useNavigate()

  async function resendConfirmation() {
    if (!unconfirmedEmail) return
    setResendBusy(true)
    setError('')
    setNotice('')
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
    setNotice('Confirmation email sent again. Check your inbox and spam folder, then log in.')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)

    // Only a real beneficiary account may enter this portal. Donor/admin
    // accounts are signed straight back out, even if the lookup fails.
    const { error: portalError } = await signInToPortal({
      email,
      password,
      role: 'beneficiary',
    })

    setLoading(false)
    if (portalError) {
      const message = portalError.message || ''
      if (/not confirmed|email.*confirm/i.test(message)) {
        setUnconfirmedEmail(email)
        setError(
          'Your email is not confirmed yet. Open the confirmation link we sent you, then log in again. If it is missing, tap Resend confirmation email.'
        )
      } else {
        setError(message)
      }
      return
    }

    setUnconfirmedEmail('')
    navigate('/beneficiary/dashboard')
  }

  return (
    <AuthLayout
      role="beneficiary"
      title="Beneficiary login"
      subtitle="Sign in to your account"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">Email address</label>
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">Password</label>
          <PasswordInput
            required
            autoComplete="current-password"
            placeholder=""
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="-mt-1 text-right">
          <Link
            to="/reset-password?role=beneficiary"
            className="text-[11px] font-semibold text-beneficiary-dark hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        {error && <p className="rounded-lg bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">{error}</p>}
        {notice && <p className="rounded-lg bg-donor-light px-3 py-2 text-xs font-semibold text-donor-dark">{notice}</p>}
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

        <Button type="submit" variant="beneficiary" disabled={loading}>
          {loading ? 'Please wait…' : 'Log in'}
        </Button>
      </form>

      <p className="mt-4 text-center text-xs text-muted">
        No account yet?{' '}
        <Link to="/beneficiary/register" className="font-bold text-beneficiary-dark hover:underline">
          Register your household
        </Link>
      </p>

      <Link to="/" className="mt-3 block text-center text-xs text-faint sm:hidden">
        ← Back to home
      </Link>
    </AuthLayout>
  )
}
