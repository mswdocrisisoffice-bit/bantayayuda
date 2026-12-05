import { Link, Outlet, useLocation } from 'react-router-dom'
import { ADMIN_GROUPS } from '../../lib/adminGroups.js'

/**
 * One page, several related screens. Rendered as a layout route: the compact
 * tab bar stays on top and the matched admin page appears below. Every tab keeps
 * its own URL, so bookmarks, page links, and the Back button still work.
 */
export default function AdminGroupTabs({ group }) {
  const { pathname } = useLocation()
  const data = ADMIN_GROUPS[group]

  if (!data) return <Outlet />

  return (
    <>
      <div
        className="no-print mb-4 flex items-center gap-2 overflow-x-auto rounded-xl border border-line bg-white/85 p-1.5 shadow-[0_1px_4px_rgba(0,0,0,0.05)]"
        aria-label={`${data.label} pages`}
      >
        <span className="hidden shrink-0 px-2 text-[10px] font-bold uppercase tracking-wide text-faint sm:inline">
          {data.label}
        </span>
        {data.tabs.map((tab) => {
          const active = pathname === tab.to
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 rounded-lg border px-3 py-2 text-[11px] font-bold transition sm:text-xs ${
                active
                  ? 'border-admin bg-admin text-white shadow-sm'
                  : 'border-line bg-white text-muted hover:border-admin hover:text-admin-dark'
              }`}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
      <Outlet />
    </>
  )
}
