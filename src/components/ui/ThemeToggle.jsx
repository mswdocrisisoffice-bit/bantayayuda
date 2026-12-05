import { useEffect, useState } from 'react'
import { THEME_EVENT, getTheme, setTheme } from '../../lib/theme.js'

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
      <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8z" />
    </svg>
  )
}

const OPTIONS = [
  { value: 'light', label: 'Light', icon: <SunIcon /> },
  { value: 'dark', label: 'Dark', icon: <MoonIcon /> },
]

/**
 * Segmented Light / Dark control. The choice is stored per signed-in account
 * on this device and applied by whichever workspace mounts it (the beneficiary
 * dashboard or the admin layout). Only rendered for users with an account —
 * without a `userId` nothing is saved and nothing renders.
 */
export default function ThemeToggle({ accent = '#1d5fa8', className = '', userId = null }) {
  const [theme, setThemeState] = useState(() => getTheme(userId))

  useEffect(() => {
    function sync(event) {
      setThemeState(event.detail === 'dark' ? 'dark' : 'light')
    }
    window.addEventListener(THEME_EVENT, sync)
    return () => window.removeEventListener(THEME_EVENT, sync)
  }, [])

  // Re-read this account's own saved choice when the signed-in user changes.
  useEffect(() => {
    setThemeState(getTheme(userId))
  }, [userId])

  function choose(value) {
    const applied = setTheme(value, userId)
    setThemeState(applied)
  }

  // Dark mode requires a signed-in account; anonymous users are never offered it.
  if (!userId) return null

  return (
    <div className={`inline-flex rounded-xl border border-line bg-line-soft/60 p-1 ${className}`}>
      {OPTIONS.map((option) => {
        const active = theme === option.value
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => choose(option.value)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              active ? 'text-white shadow-sm' : 'text-muted hover:text-ink'
            }`}
            style={active ? { background: accent } : undefined}
          >
            {option.icon}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
