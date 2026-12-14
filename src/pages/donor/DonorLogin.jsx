import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import AuthLayout from '../../components/AuthLayout.jsx'
import Button from '../../components/ui/Button.jsx'
import PasswordInput from '../../components/ui/PasswordInput.jsx'
import PasswordChecklist, { isStrongPassword } from '../../components/ui/PasswordChecklist.jsx'
import { AVATAR_PRESETS, PresetAvatarIcon } from '../../components/ui/AvatarPresets.jsx'
import { supabase } from '../../lib/supabase.js'
import { rememberRole, signInToPortal, watchEmailConfirmation } from '../../lib/portalRole.js'
import { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'

const inputClass =
  'w-full rounded-lg border border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-donor focus:ring-2 focus:ring-donor/15'

export default function DonorLogin() {
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [barangay, setBarangay] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isRegister, setIsRegister] = useState(false)
  const [avatarMode, setAvatarMode] = useState('preset') // 'preset' | 'upload'
  const [avatarPreset, setAvatarPreset] = useState(AVATAR_PRESETS[0].id)
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const stopWatching = useRef(null)
  const navigate = useNavigate()
  // Registration cannot proceed until all four checks pass and both fields match.
  const canSubmit = !isRegister || (isStrongPassword(password) && password === confirmPassword)

  useEffect(() => () => stopWatching.current?.(), [])

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    stopWatching.current?.()
    stopWatching.current = null
    setError('')
    setNotice('')
    setLoading(true)

    if (!isRegister) {
      // A beneficiary/admin account must not be able to open the donor portal.
      const { error: portalError } = await signInToPortal({ email, password, role: 'donor' })
      setLoading(false)
      if (portalError) { setError(portalError.message); return }
      navigate('/donor/dashboard')
      return
    }

    // Confirm the password before creating the account, just like the
    // beneficiary and admin registration forms.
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

    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/donor/dashboard`,
        data: {
          role: 'donor',
          full_name: fullName,
          username,
          barangay: barangay.trim() || null,
          avatar_preset: avatarMode === 'preset' ? avatarPreset : null,
        },
      },
    })

    if (authError) {
      setLoading(false)
      setError(authError.message)
      return
    }

    // When email confirmation is on, Supabase creates the user but returns no
    // session yet. Do not let the browser into the dashboard until the donor
    // confirms the email and signs in — same as the admin/beneficiary portals.
    if (!data?.session) {
      setLoading(false)
      setNotice('Account created. Check your email to confirm.')
      stopWatching.current = watchEmailConfirmation({
        email,
        password,
        role: 'donor',
        onSignedIn: () => navigate('/donor/dashboard'),
      })
      return
    }

    const userId = data?.user?.id
    if (userId) {
      rememberRole(userId, 'donor')
      if (avatarMode === 'upload' && avatarFile) {
        const ext = avatarFile.name.split('.').pop()
        const path = `${userId}/avatar.${ext}`
        const { error: uploadError } = await supabase.storage.from('avatars').upload(path, avatarFile, { upsert: true })
        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path)
          await supabase.from('profiles').update({ avatar_url: publicUrlData.publicUrl }).eq('id', userId)
        }
      }
    }

    setLoading(false)
    navigate('/donor/dashboard')
  }

  return (
    <AuthLayout
      role="donor"
      title={isRegister ? 'Register as donor' : 'Donor login'}
      subtitle={isRegister ? 'Create a donor account' : 'Sign in to your account'}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {isRegister && (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Full name</label>
              <input required placeholder="e.g. Maria Santos" value={fullName} onChange={(e) => setFullName(e.target.value)}
                className={inputClass} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Username</label>
              <input required placeholder="e.g. maria_santos" value={username} onChange={(e) => setUsername(e.target.value)}
                className={inputClass} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Barangay</label>
              <select required value={barangay} onChange={(e) => setBarangay(e.target.value)} className={inputClass}>
                <option value="">Select your barangay</option>
                {BARANGAY_POSITIONS.map((b) => (
                  <option key={b.name} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Avatar</label>
              <div className="mb-2 flex gap-2">
                <button type="button" onClick={() => setAvatarMode('preset')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${avatarMode === 'preset' ? 'bg-donor text-white shadow-sm' : 'bg-line-soft text-muted hover:bg-line'}`}>
                  Pick an avatar
                </button>
                <button type="button" onClick={() => setAvatarMode('upload')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${avatarMode === 'upload' ? 'bg-donor text-white shadow-sm' : 'bg-line-soft text-muted hover:bg-line'}`}>
                  Upload photo
                </button>
              </div>

              {avatarMode === 'preset' && (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  {AVATAR_PRESETS.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setAvatarPreset(p.id)}
                      className={`flex aspect-square w-full items-center justify-center rounded-xl ring-2 transition hover:scale-105 ${
                        avatarPreset === p.id ? 'ring-donor ring-offset-2' : 'ring-transparent'
                      }`}
                      style={{ background: p.bg }}
                    >
                      <PresetAvatarIcon id={p.id} size={22} />
                    </button>
                  ))}
                </div>
              )}

              {avatarMode === 'upload' && (
                <div className="flex items-center gap-3">
                  {avatarPreview ? (
                    <img src={avatarPreview} alt="Preview" className="h-14 w-14 rounded-full object-cover ring-2 ring-donor/30" />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-line-soft text-[10px] text-faint">
                      No photo
                    </div>
                  )}
                  <input type="file" accept="image/*" onChange={handleFileChange}
                    className="min-w-0 flex-1 text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-donor file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
                </div>
              )}
            </div>
          </>
        )}
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">Email address</label>
          <input type="email" required placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)}
            className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted">Password</label>
          {isRegister && (
            <PasswordChecklist password={password} accent="#4d7c0f" className="mb-2" />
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
        {!isRegister && (
          <div className="-mt-1 text-right">
            <Link
              to="/reset-password?role=donor"
              className="text-[11px] font-semibold text-donor-dark hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        )}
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
            <p className="text-[11px] text-faint">Both passwords must match.</p>
          </>
        )}
        {error && <p className="rounded-lg bg-admin-light px-3 py-2 text-xs font-semibold text-admin-dark">{error}</p>}
        {notice && <p className="rounded-lg bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">{notice}</p>}
        <Button type="submit" variant="donor" disabled={loading || !canSubmit}>
          {loading ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
        </Button>
      </form>

      <button onClick={() => { stopWatching.current?.(); stopWatching.current = null; setIsRegister((v) => !v); setError(''); setNotice('') }} className="mt-4 w-full text-center text-sm font-semibold text-donor-dark hover:underline">
        {isRegister ? 'Already have an account? Log in' : "Don't have an account? Register"}
      </button>

      <Link to="/" className="mt-3 block text-center text-xs text-faint sm:hidden">
        ← Back to home
      </Link>
    </AuthLayout>
  )
}
