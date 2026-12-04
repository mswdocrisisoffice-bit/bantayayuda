// Light / dark theme preference.
//
// Dark mode is scoped to the beneficiary dashboard only. NOTHING here applies
// `.dark` to the whole app anymore — the beneficiary dashboard adds `.dark`
// to its own scope and removes it when it unmounts. Other systems (donor,
// admin, landing) are unaffected. The choice is saved on this device.
const STORAGE_KEY = 'bantayayuda-theme'
const THEME_EVENT = 'bantayayuda:theme'

export function getTheme() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // localStorage can be blocked (private mode); fall back to light.
  }
  return 'light'
}

// Persist the choice and notify listeners. Does NOT apply `.dark` globally;
// the beneficiary dashboard applies it to its own scope.
export function setTheme(theme) {
  const value = theme === 'dark' ? 'dark' : 'light'
  try {
    window.localStorage.setItem(STORAGE_KEY, value)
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
