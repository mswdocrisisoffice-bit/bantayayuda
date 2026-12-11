import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { AdminTabs, icons as adminIcons } from './AdminDashboard.jsx'
import { groupMatches } from '../../lib/adminGroups.js'
import { THEME_EVENT, applyThemeTo, clearThemeFrom, getTheme } from '../../lib/theme.js'
import { getLocalUser } from '../../lib/offlineQueue.js'
import OfflineStatus from '../../components/OfflineStatus.jsx'
import PinGate from '../../components/PinGate.jsx'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

/* The four destinations staff reach most often on a phone. Aid opens the
   individual household flow first; batch distribution is one tab away. */
const MOBILE_NAV = [
  { label: 'Overview', to: '/admin/dashboard', icon: 'overview' },
  { label: 'Aid', to: '/admin/batches/individual', icon: 'batch', group: 'aid' },
  { label: 'Donations', to: '/admin/donations', icon: 'donations' },
  { label: 'Reports', to: '/admin/reports', icon: 'reports' },
]

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [themeUserId, setThemeUserId] = useState(null)
  const [theme, setThemeState] = useState('light')
  const { pathname } = useLocation()

  // Keep the admin workspace on the staff member's own saved theme while any
  // admin page is open. The choice is stored per account and removed when the
  // admin layout unmounts, so donor and beneficiary pages keep their own look.
  useEffect(() => {
    let alive = true
    getLocalUser().then((user) => {
      if (alive) setThemeUserId(user?.id || null)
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

  useEffect(() => {
    setThemeState(getTheme(themeUserId))
  }, [themeUserId])

  const effectiveTheme = themeUserId && theme === 'dark' ? 'dark' : 'light'

  useEffect(() => {
    const root = document.documentElement
    applyThemeTo(root, effectiveTheme)
    return () => clearThemeFrom(root)
  }, [effectiveTheme])

  return (
    <div className="role-admin relative min-h-screen">
      {/* Soft brand-tinted background: dim glows drift slowly behind the cards,
          matching the login pages without competing with the content. */}
      <div className="admin-bg no-print fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <span className="admin-bg-orb admin-bg-orb-red" />
        <span className="admin-bg-orb admin-bg-orb-navy" />
        <span className="admin-bg-orb admin-bg-orb-blue" />
      </div>

      <OfflineStatus />
      <PinGate />

      <div className="flex min-h-screen">
        <AdminTabs
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* No top bar on phones — the bottom navigation is the only menu there. */}
          <div className="mx-auto w-full max-w-5xl flex-1 px-3 pb-28 pt-4 sm:px-4 sm:py-8">
            <Outlet />
          </div>
        </div>
      </div>

      {/* ── Phone bottom navigation ── */}
      {/* z-[38] keeps it above the map (z-[35]) so its buttons stay tappable,
          but below the PIN controls (z-40) and the drawer (z-50). */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-[38] border-t border-line/80 bg-white/90 shadow-[0_-8px_24px_-12px_rgba(16,24,40,0.28)] backdrop-blur-xl lg:hidden">
        <div
          className="mx-auto flex max-w-lg items-stretch"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {MOBILE_NAV.map((item) => {
            /* A group stays highlighted on any of its tabs. */
            const active = item.group
              ? groupMatches(item.group, pathname)
              : pathname === item.to
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`group flex flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold transition-colors ${
                  active ? 'text-admin-dark' : 'text-faint hover:text-muted'
                }`}
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                    active
                      ? 'bg-admin-light text-admin-dark ring-1 ring-admin-border'
                      : 'group-hover:bg-line-soft'
                  }`}
                >
                  <Icon path={adminIcons[item.icon]} className="h-5 w-5" />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            )
          })}
          <button
            onClick={() => setMobileOpen(true)}
            className="group flex flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold text-faint transition-colors hover:text-muted"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl transition-colors group-hover:bg-line-soft">
              <Icon
                path={<><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></>}
                className="h-5 w-5"
              />
            </span>
            <span>Menu</span>
          </button>
        </div>
      </nav>
    </div>
  )
}