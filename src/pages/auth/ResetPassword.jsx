import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/AuthLayout.jsx'
import Button from '../../components/ui/Button.jsx'
import PasswordInput from '../../components/ui/PasswordInput.jsx'
import PasswordChecklist, { isStrongPassword } from '../../components/ui/PasswordChecklist.jsx'
import { supabase } from '../../lib/supabase.js'

const ROLE_STORAGE_KEY = 'bantayayuda:reset-role'

const THEMES = {
  donor: {
    accent: '#4d7c0f',
    variant: 'donor',
    login: '/donor/login',
    loginLabel: 'donor login',
    input: 'focus:border-donor focus:ring-donor/15',
    soft: 'bg-donor-light text-donor-dark',
  },
  beneficiary: {
    accent: '#2563a8',
    variant: 'beneficiary',
    login: '/beneficiary/login',
    loginLabel: 'beneficiary login',
    input: 'focus:border-beneficiary focus:ring-beneficiary/15',
    soft: 'bg-beneficiary-light text-beneficiary-dark',
  },
}

function savedRole() {
  try {
    const raw = localStorage.getItem(ROLE_STORAGE_KEY)
    return raw === 'beneficiary' || raw === 'donor' ? raw : ''
  } catch {
    return ''
  }
}

export default function ResetPassword() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const roleParam = params.get('role')
  const role =
    roleParam === 'donor' || roleParam === 'beneficiary'
      ? roleParam
      : savedRole() || 'donor'
  const theme = THEMES[role]

  const [checking, setChecking] = useState(true)
  const [sessionMode, setSessionMode] = useState(false)
  const [step, setStep] = useState('request') // request | code | password | done
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)

  const canSavePassword = isStrongPassword(password) && password === confirmPassword
  const inputClass = `w-full rounded-lg border border-line bg-white px-4 py-3 text-sm outline-none transition ${theme.input}`

  /* A recovery link signs the user in before this page loads. If a session is
     already present, skip the email step and go straight to the new password. */
  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      if (data?.session) {
        setSessionMode(true)
        setStep('password')
      }
      setChecking(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setSessionMode(true)
        setStep('password')
        setChecking(false)
      }
    })

    return () => {
      active = false
      sub?.subscription?.unsubscribe?.()
    }
  }, [])

  async function sendResetEmail() {
    const clean = email.trim()
    if (!clean) {
      setError('Enter your email address first.')
      return false
    }

    setError('')
    setNotice('')
    setLoading(true)
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, role)
    } catch {
      // Private browsing — the query param still carries the role.
    }

    const { error: sendError } = await supabase.auth.resetPasswordForEmail(clean, {
      redirectTo: `${window.location.origin}/reset-password?role=${role}`,
    })
    setLoading(false)

    if (sendError) {
      setError(sendError.message)
      return false
    }

    setNotice(
      `If ${clean} is registered, we sent a 6-digit code and a reset link. Enter the code below, or open the link in the email.`
    )
    return true
  }

  async function handleRequest(e) {
    e.preventDefault()
    const ok = await sendResetEmail()
    if (ok) setStep('code')
  }

  async function handleSavePassword(e) {
    e.preventDefault()
    if (!isStrongPassword(password)) {
      setError('Password is not strong enough yet. Meet every item on the checklist.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Check both password fields.')
      return
    }

    setError('')
    setNotice('')
    setLoading(true)

    // Coming from the emailed code: trade it for a recovery session first.
    if (!sessionMode) {
      if (!code.trim()) {
        setLoading(false)
        setError('Enter the 6-digit code from your email.')
        return
      }
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'recovery',
      })
      if (verifyError) {
        setLoading(false)
        setError(verifyError.message)
        return
      }
    }

    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setLoading(false)
      setError(updateError.message)
      return
    }

    // Do not leave the browser signed in after a reset.
    await supabase.auth.signOut()
    setLoading(false)
    setStep('done')
  }

  const titles = {
    request: {
      title: 'Forgot password',
      subtitle: `Recover your ${theme.loginLabel} with a code sent to your email`,
    },
    code: {
      title: 'Enter your reset code',
      subtitle: 'Use the 6-digit code from the email, then choose a new password',
    },
    password: {
      title: 'Choose a new password',
      subtitle: 'Your reset link is verified — set a new password to continue',
    },
    done: {
      title: 'Password updated',
      subtitle: 'You can now sign in with your new password',
    },
  }

  return (
    <AuthLayout role={role} title={titles[step].title} subtitle={titles[step].subtitle}>
      {checking ? (
        <p className="text-xs text-faint">Checking your reset link…</p>
      ) : step === 'done' ? (
        <div className="space-y-4">
          <p className={`rounded-lg px-3 py-2 text-xs font-semibold ${theme.soft}`}>
            ✓ Your password was changed. Log in using the new password.
          </p>
          <Link
            to={theme.login}
            className="block w-full rounded-lg bg-ink px-5 py-3 text-center text-sm font-bold text-white shadow-sm transition-colors hover:bg-black"
          >
            Go to {theme.loginLabel}
          </Link>
        </div>
      ) : step === 'request' ? (
        <form onSubmit={handleRequest} className="space-y-3">
          <p className="rounded-lg bg-line-soft px-3 py-2 text-[11px] leading-relaxed text-muted">
            Enter the email you registered with. We will send a 6-digit code (PIN) and a reset link
            so you can open your account again even if you forgot the password.
          </p>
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

          {error && <p className={`rounded-lg px-3 py-2 text-xs font-semibold ${theme.soft}`}>{error}</p>}

          <Button type="submit" variant={theme.variant} disabled={loading}>
            {loading ? 'Sending…' : 'Send reset code'}
          </Button>

          <Link to={theme.login} className="block text-center text-xs font-semibold text-faint hover:text-ink">
            ← Back to login
          </Link>
        </form>
      ) : (
        <form onSubmit={handleSavePassword} className="space-y-3">
          {notice && <p className={`rounded-lg px-3 py-2 text-[11px] font-semibold leading-relaxed ${theme.soft}`}>{notice}</p>}

          {!sessionMode && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">6-digit code (PIN)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  placeholder="e.g. 123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
                  className={`${inputClass} tracking-[0.35em]`}
                />
                <p className="mt-1 text-[11px] text-faint">
                  No code in the email? Open the reset link instead — it brings you to this page.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await sendResetEmail()
                  if (ok) setStep('code')
                }}
                disabled={loading}
                className="w-full rounded-lg border border-line bg-white px-4 py-2 text-xs font-semibold text-muted transition hover:bg-line-soft disabled:opacity-60"
              >
                Resend code
              </button>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">New password</label>
            <PasswordChecklist password={password} accent={theme.accent} className="mb-2" />
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              placeholder=""
              label="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Confirm new password</label>
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              placeholder=""
              label="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
            />
            {confirmPassword && password !== confirmPassword && (
              <p className="mt-1 text-[11px] font-semibold text-admin">Passwords do not match.</p>
            )}
          </div>

          {error && <p className={`rounded-lg px-3 py-2 text-xs font-semibold ${theme.soft}`}>{error}</p>}

          <Button type="submit" variant={theme.variant} disabled={loading || !canSavePassword}>
            {loading ? 'Saving…' : 'Save new password'}
          </Button>

          <button
            type="button"
            onClick={() => {
              setError('')
              setNotice('')
              navigate(theme.login)
            }}
            className="w-full text-center text-xs font-semibold text-faint hover:text-ink"
          >
            ← Back to login
          </button>
        </form>
      )}
    </AuthLayout>
  )
}
