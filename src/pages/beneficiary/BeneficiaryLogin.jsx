import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import AuthLayout from '../../components/AuthLayout.jsx'
import Button from '../../components/ui/Button.jsx'
import PasswordInput from '../../components/ui/PasswordInput.jsx'
import { supabase } from '../../lib/supabase.js'

const inputClass =
  'w-full rounded-lg border border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-beneficiary focus:ring-2 focus:ring-beneficiary/15'

export default function BeneficiaryLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })

    if (authError) {
      setLoading(false)
      setError(authError.message)
      return
    }

    // Keep the portals separate: a donor/admin account should not open a
    // beneficiary dashboard. A failed role lookup does not block sign-in.
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle()

    if (profile?.role && profile.role !== 'beneficiary') {
      await supabase.auth.signOut()
      setLoading(false)
      setError('This portal is for beneficiary accounts only. Please use your role\'s login page.')
      return
    }

    setLoading(false)
    navigate('/beneficiary/dashboard')
  }

  return (
    <AuthLayout
      role="beneficiary"
      title="Beneficiary login"
      subtitle="Record your aid with a QR reference"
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
            placeholder="Password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        {error && <p className="rounded-lg bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">{error}</p>}

        <Button type="submit" variant="beneficiary" disabled={loading}>
          {loading ? 'Please wait…' : 'Log in to my account'}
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
