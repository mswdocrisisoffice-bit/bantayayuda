import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import AuthLayout from '../../components/AuthLayout.jsx'
import Button from '../../components/ui/Button.jsx'
import PasswordInput from '../../components/ui/PasswordInput.jsx'
import PasswordChecklist, { isStrongPassword } from '../../components/ui/PasswordChecklist.jsx'
import { supabase } from '../../lib/supabase.js'
import { forgetRole, rememberRole, signInToPortal, watchEmailConfirmation } from '../../lib/portalRole.js'

const inputClass =
  'w-full rounded-lg border border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/15'

export default function AdminLogin() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [isRegister, setIsRegister] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const stopWatching = useRef(null)
  const navigate = useNavigate()
  // Registration cannot proceed until all four checks pass and both fields match.
  const canSubmit = !isRegister || (isStrongPassword(password) && password === confirmPassword)

  useEffect(() => () => stopWatching.current?.(), [])

  async function handleSubmit(e) {
    e.preventDefault()
    stopWatching.current?.()
    stopWatching.current = null
    setError('')
    setNotice('')
    setLoading(true)

    if (!isRegister) {
      // Admin accounts are the only ones allowed into the workspace.
      const { error: portalError } = await signInToPortal({
        email,
        password,
        role: 'admin',
      })
      setLoading(false)
      if (portalError) {
        setError(
          portalError.message.includes('not an admin')
            ? 'This account is not registered as an administrator.'
            : portalError.message
        )
        return
      }
      navigate('/admin/dashboard')
      return
    }

    if (!isStrongPassword(password)) {
      setLoading(false)
      setError('Password is not strong enough yet. Meet every item on the checklist below.')
      return
    }
    if (password !== confirmPassword) {
      setLoading(false)
      setError('Passwords do not match. Check both password fields.')
      return
    }
    if (!accessCode.trim()) {
      setLoading(false)
      setError('Enter the access code to register an admin account.')
      return
    }

    // The database trigger checks the single MSWDO code before it grants the
    // admin role. Without a valid code, signup fails instead of silently
    // creating a normal donor account.
    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/admin/dashboard`,
        data: {
          role: 'admin',
          full_name: fullName.trim(),
          admin_code: accessCode.trim().toUpperCase(),
        },
      },
    })

    if (authError) {
      setLoading(false)
      setError(authError.message)
      return
    }

    const userId = data?.user?.id

    // Email confirmation can return no session yet. In that case there is no
    // profile row to read until the user confirms and logs in.
    if (data?.session && userId) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle()

      if (profile?.role !== 'admin') {
        await supabase.auth.signOut()
        forgetRole()
        setLoading(false)
        setError('Invalid MSWDO access code.')
        return
      }
      rememberRole(userId, 'admin')
    }

    setLoading(false)
    if (!data?.session) {
      setNotice('Account created. Check your email to confirm.')
      stopWatching.current = watchEmailConfirmation({
        email,
        password,
        role: 'admin',
        onSignedIn: () => navigate('/admin/dashboard'),
      })
      return
    }
    navigate('/admin/dashboard')
  }

  return (
    <AuthLayout
      role="admin"
      title={isRegister ? 'Register MSWDO account' : 'Administrator login'}
      subtitle={isRegister ? 'Create a staff account' : 'MSWDO staff sign-in'}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {isRegister && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Full name</label>
            <input
              required
              placeholder="e.g. Juan Dela Cruz"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClass}
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">Staff email address</label>
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="you@mswdo.gov.ph"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">Password</label>
          {isRegister && (
            <PasswordChecklist password={password} accent="#A32D2D" className="mb-2" />
          )}
          <PasswordInput
            required
            minLength={isRegister ? 8 : undefined}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            placeholder=""
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        {isRegister && (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Confirm password</label>
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                placeholder=""
                label="Confirm password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass}
              />
              {confirmPassword && password !== confirmPassword && (
                <p className="mt-1 text-[11px] font-semibold text-admin">Passwords do not match.</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Access code</label>
              <input
                required
                inputMode="numeric"
                placeholder="Enter access code"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                className={inputClass}
              />
              <p className="mt-1 text-[11px] text-faint">Ask the system administrator for the code.</p>
            </div>
          </>
        )}

        {error && <p className="rounded-lg bg-admin-light px-3 py-2 text-xs font-semibold text-admin-dark">{error}</p>}
        {notice && <p className="rounded-lg bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">{notice}</p>}

        <Button type="submit" variant="admin" disabled={loading || !canSubmit}>
          {loading ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
        </Button>
      </form>

      <button
        type="button"
        onClick={() => {
          stopWatching.current?.()
          stopWatching.current = null
          setIsRegister((v) => !v)
          setError('')
          setNotice('')
        }}
        className="mt-4 w-full text-center text-sm font-semibold text-admin-dark hover:underline"
      >
        {isRegister ? 'Already have an account? Log in' : 'Need an MSWDO account? Register'}
      </button>


      <Link to="/" className="mt-3 block text-center text-xs text-faint sm:hidden">
        ← Back to home
      </Link>
    </AuthLayout>
  )
}
