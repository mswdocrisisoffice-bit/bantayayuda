import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { THEME_EVENT, applyThemeTo, clearThemeFrom, getTheme } from '../lib/theme.js'
import { getLocalUser } from '../lib/offlineQueue.js'

/**
 * Keeps the per-account dark-mode choice applied across every signed-in portal
 * page (beneficiary dashboard, aid history, donor dashboard, …). It lives on a
 * layout route, so moving between those pages does not remove `.dark` and
 * flash back to light. `.dark` is toggled on <html> while mounted and removed
 * on unmount, so the public pages are never affected.
 */
export default function PortalThemeScope({ children }) {
  const [userId, setUserId] = useState(null)
  const [theme, setThemeState] = useState('light')

  // Who is signed in on this device? Works offline from the saved session.
  useEffect(() => {
    let alive = true
    getLocalUser().then((user) => {
      if (alive) setUserId(user?.id || null)
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    function sync(event) {
      setThemeState(event.detail === 'dark' ? 'dark' : 'light')
    }
    window.addEventListener(THEME_EVENT, sync)
    return () => window.removeEventListener(THEME_EVENT, sync)
  }, [])

  // Re-read this account's own saved choice when the signed-in user changes
  // (e.g. a different person signs in on a shared device).
  useEffect(() => {
    setThemeState(getTheme(userId))
  }, [userId])

  // No signed-in account → always light; one user's choice never leaks to another.
  const effectiveTheme = userId && theme === 'dark' ? 'dark' : 'light'

  useEffect(() => {
    const root = document.documentElement
    applyThemeTo(root, effectiveTheme)
    return () => clearThemeFrom(root)
  }, [effectiveTheme])

  return children ?? <Outlet />
}
