// Light / dark theme preference.
//
// The choice is saved PER ACCOUNT on this device (`bantayayuda-theme:<userId>`):
// only a signed-in user who picks dark mode gets dark mode, and one user's
// choice never changes another person's screen on a shared device. The
// beneficiary dashboard and the admin workspace each apply `.dark` to their
// own scope while mounted, so the public, donor, and other systems keep their
// own look. Without a signed-in account there is no dark mode and nothing is
// saved.
const STORAGE_KEY = 'bantayayuda-theme'
const THEME_EVENT = 'bantayayuda:theme'

function storageKeyFor(userId) {
  return `${STORAGE_KEY}:${userId}`
}

// Read the saved choice for one account. Anonymous / account-less viewers
// always get light; another user's saved choice is never read.
export function getTheme(userId) {
  if (!userId) return 'light'
  try {
    const saved = window.localStorage.getItem(storageKeyFor(userId))
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // localStorage can be blocked (private mode); fall back to light.
  }
  return 'light'
}

// Persist the choice for one account and notify listeners. Does NOT apply
// `.dark` globally; the beneficiary dashboard applies it to its own scope.
// Without a signed-in account nothing is saved and light is returned.
export function setTheme(theme, userId) {
  const value = theme === 'dark' ? 'dark' : 'light'
  if (!userId) return 'light'
  try {
    window.localStorage.setItem(storageKeyFor(userId), value)
  } catch {
    // Ignore storage errors — the theme still applies for this session.
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: value }))
  return value
}

// Apply `.dark` to a specific root element (not necessarily the entire app).
export function applyThemeTo(root, theme) {
  if (!root) return
  const value = theme === 'dark' ? 'dark' : 'light'
  root.classList.toggle('dark', value === 'dark')
  root.dataset.theme = value
  root.style.colorScheme = value
}

// Remove any `.dark` that was applied to a root element.
export function clearThemeFrom(root) {
  if (!root) return
  root.classList.remove('dark')
  root.dataset.theme = 'light'
  root.style.colorScheme = 'light'
}

export { THEME_EVENT, STORAGE_KEY }
