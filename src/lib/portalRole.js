// Keeps the donor, beneficiary, and admin portals separate.
//
// The profile `role` is the source of truth, but the browser also caches it so
// a beneficiary who is already signed in can still open the app offline. RLS is
// the real security boundary; these checks keep people out of the wrong UI.
import { supabase } from './supabase.js'

const ROLE_CACHE_KEY = 'bantayayuda:portal-role'

export function rememberRole(userId, role) {
  if (!userId || !role) return
  try {
    localStorage.setItem(ROLE_CACHE_KEY, JSON.stringify({ userId, role }))
  } catch {
    // Private browsing / storage full — the online check still works.
  }
}

export function forgetRole() {
  try {
    localStorage.removeItem(ROLE_CACHE_KEY)
  } catch {
    // Nothing to clear.
  }
}

function cachedRole(userId) {
  try {
    const raw = localStorage.getItem(ROLE_CACHE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    return saved?.userId === userId ? saved.role || null : null
  } catch {
    return null
  }
}

const WRONG_PORTAL_MESSAGE = {
  beneficiary: 'This account is not a beneficiary account. Please use the login page for your role.',
  donor: 'This account is not a donor account. Please use the login page for your role.',
  admin: 'This account is not an admin account. Please use the login page for your role.',
}

/**
 * Sign in only if the account has exactly the required role. A donor account
 * can no longer open the beneficiary portal (or the other way around).
 */
export async function signInToPortal({ email, password, role }) {
  const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })
  if (authError) return { error: authError }

  const userId = data?.user?.id
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()

  if (profileError || profile?.role !== role) {
    await supabase.auth.signOut()
    forgetRole()
    return {
      error: new Error(
        profileError
          ? 'Could not verify this account. Check your connection and try again.'
          : WRONG_PORTAL_MESSAGE[role] || 'This account cannot use this portal.'
      ),
    }
  }

  // Archived accounts keep their history but cannot sign in.
  if (profile.archived_at) {
    await supabase.auth.signOut()
    forgetRole()
    return {
      error: new Error('This account has been archived. Please contact the administrator.'),
    }
  }

  rememberRole(userId, profile.role)
  return { user: data.user }
}

/**
 * Check the role of the current session. Online, the profile row is read
 * fresh; offline, the role saved at login is used. RLS still limits data.
 */
export async function checkPortalRole(requiredRole) {
  const { data, error: sessionError } = await supabase.auth.getSession()
  const user = data?.session?.user
  if (sessionError || !user) return { ok: false, reason: 'signed-out' }

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()

    if (!profileError) {
      const role = profile?.role || null
      if (role) rememberRole(user.id, role)
      // An archived account is signed out even if it still has a session.
      if (profile?.archived_at) {
        return { ok: false, user, role, reason: 'archived' }
      }
      return role === requiredRole
        ? { ok: true, user, role }
        : { ok: false, user, role, reason: 'wrong-role' }
    }
  }

  const role = cachedRole(user.id)
  if (role) {
    return role === requiredRole
      ? { ok: true, user, role, offline: true }
      : { ok: false, user, role, reason: 'wrong-role' }
  }

  // An older session created before role caching has no local role and there
  // is no connection to verify it. Let the cached session through; the first
  // online check will verify it. Data access stays protected by RLS.
  return { ok: true, user, role: null, unverified: true }
}

/**
 * A confirmation link clicked on another device cannot move a session into
 * this browser. Keep trying the password sign-in with the credentials the
 * user just typed, so this page continues automatically once the email is
 * confirmed anywhere. Returns a cancel function; the caller must call it on
 * unmount or after a successful sign-in.
 */
export function watchEmailConfirmation({
  email,
  password,
  role,
  onSignedIn,
  intervalMs = 30000,
  timeoutMs = 5 * 60 * 1000,
}) {
  let active = true
  let timer = null
  const startedAt = Date.now()

  async function attempt() {
    if (!active || !email || !password) return
    const { user, error } = await signInToPortal({ email, password, role })
    if (!active) return

    if (!error && user) {
      stop()
      onSignedIn?.(user)
      return
    }

    // Repeated sign-in attempts can hit Supabase's rate limit. Stop instead of
    // making the real login fail later; the user can log in manually after
    // confirming the email.
    if (error && /rate limit|too many requests|security purposes/i.test(error.message || '')) {
      stop()
      return
    }

    if (Date.now() - startedAt >= timeoutMs) stop()
  }

  function stop() {
    active = false
    if (timer) clearInterval(timer)
    timer = null
  }

  attempt()
  timer = setInterval(attempt, intervalMs)
  return stop
}
