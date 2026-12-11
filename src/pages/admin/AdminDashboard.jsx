import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import BarangayMap, { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'
import NewsCarousel from '../../components/ui/NewsCarousel.jsx'
import { ADMIN_NAV, groupLanding, groupMatches } from '../../lib/adminGroups.js'
import { supabase } from '../../lib/supabase.js'
import { EXPIRY_WARNING_DAYS, expiryInfo } from '../../lib/expiry.js'
import { useRealtimeTable } from '../../lib/useRealtimeTable.js'
import bantayayudaSeal from '../../assets/bantayayuda-seal.png'

/* Same cutoff used by Inventory and Reports, so the alert agrees with those pages. */
const LOW_STOCK_THRESHOLD = 10

/* ── Small inline icons (no external icon library installed) ── */
function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}
export const icons = {
  overview: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  donations: <><path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" /><path d="M2 7h20v5H2z" /><path d="M12 22V7" /><path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" /><path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" /></>,
  beneficiaries: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  distribution: <><rect x="1" y="7" width="13" height="10" rx="1" /><path d="M14 10h4l3 3v4h-3" /><circle cx="6" cy="19" r="1.6" /><circle cx="17" cy="19" r="1.6" /></>,
  inventory: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></>,
  reports: <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></>,
  batch: <><path d="M3 7h18v4H3z" /><path d="M5 11v9h14v-9" /><path d="M12 11v9" /><path d="M12 7V4" /><path d="M9 7c0-2 1.5-3 3-3s3 1 3 3" /></>,
  generator: <><path d="M6 2h9l5 5v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" /><path d="M15 2v5h5" /><path d="M8 13h8" /><path d="M8 17h5" /></>,
  archive: <><rect x="2.5" y="4" width="19" height="4.5" rx="1" /><path d="M4 8.5V19a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8.5" /><path d="M10 12.5h4" /></>,
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h6" /></>,
  record: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h4" /></>,
  barangay: <><path d="M12 2 3 7v13h18V7z" /><path d="M9 21v-6h6v6" /></>,
  staff: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  manual: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  limit: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="M9 15V9l3 3 3-3v6" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  news: <><path d="M4 4h13v16H6a2 2 0 0 1-2-2z" /><path d="M17 8h3v10a2 2 0 0 1-2 2H6" /><path d="M7 8h7M7 12h7M7 16h4" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
}

/* Aid distribution is one grouped page with tabs; every other destination is
   its own separate item. */
export const TABS = ADMIN_NAV

/* Look items up by URL or group so adding a destination cannot silently shift
   the sidebar groups. */
const navTo = (to) => TABS.find((item) => item.to === to)
const navGroup = (group) => TABS.find((item) => item.group === group)

const GROUPS = [
  { title: null, items: [navTo('/admin/dashboard')] },
  { title: 'Aid', items: [navGroup('aid')] },
  { title: 'Donations & stock', items: [navTo('/admin/donations'), navTo('/admin/inventory')] },
  { title: 'Reports', items: [navTo('/admin/reports'), navTo('/admin/report-generator'), navTo('/admin/ris')] },
  { title: 'Account', items: [navTo('/admin/archive'), navTo('/admin/news'), navTo('/admin/staff-profile')] },
]

export function AdminTabs({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  /* On a phone the drawer always shows full labels, even if it was collapsed on desktop. */
  const showLabels = !collapsed || mobileOpen

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/admin/login')
  }

  const groups = GROUPS

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/10 bg-navy text-white shadow-2xl transition-all duration-200 lg:sticky lg:top-0 lg:h-screen
          w-64 ${collapsed ? 'lg:w-[72px]' : 'lg:w-64'}
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <Link
          to="/admin/dashboard"
          className="flex items-center gap-3 border-b border-white/10 px-4 py-4 transition-colors hover:bg-white/5"
          onClick={() => setMobileOpen(false)}
        >
          <img src={bantayayudaSeal} alt="BantayAyuda seal" className="h-10 w-10 shrink-0" />
          {showLabels && (
            <div className="min-w-0">
              <div className="truncate text-base font-bold leading-tight tracking-tight">BantayAyuda</div>
              <div className="truncate text-[10px] text-white/60">Manolo Fortich</div>
            </div>
          )}
        </Link>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
          {groups.map((g, i) => (
            <div key={i}>
              {g.title && showLabels && (
                <div className="mb-2 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
                  {g.title}
                </div>
              )}
              <div className="space-y-0.5">
                {g.items.map((t) => {
                  const to = t.to || groupLanding(t.group)
                  const active = t.group ? groupMatches(t.group, pathname) : pathname === t.to
                  return (
                    <Link
                      key={to}
                      to={to}
                      onClick={() => setMobileOpen(false)}
                      title={t.label}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-all duration-150 ${
                        active
                          ? 'bg-admin text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_14px_-8px_rgba(163,45,45,0.9)] ring-1 ring-white/10'
                          : 'text-white/65 hover:bg-white/10 hover:text-white'
                      } ${showLabels ? '' : 'justify-center'}`}
                    >
                      <Icon path={icons[t.icon]} className="h-4 w-4 shrink-0" />
                      {showLabels && <span className="min-w-0 truncate">{t.label}</span>}
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t border-white/10 px-2.5 py-3">
          {showLabels && (
            <span className="flex w-fit items-center gap-1.5 rounded-full bg-admin/90 px-3 py-1.5 text-[11px] font-bold text-white ring-1 ring-white/15">
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
              Administrator
            </span>
          )}
          <button
            onClick={handleLogout}
            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-xs font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white ${showLabels ? '' : 'justify-center'}`}
          >
            <Icon path={icons.logout} className="h-4 w-4 shrink-0" />
            {showLabels && 'Log out'}
          </button>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden w-full items-center justify-center rounded-lg px-2.5 py-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white lg:flex"
          >
            <Icon path={collapsed ? icons.chevronRight : icons.chevronLeft} className="h-4 w-4" />
          </button>
        </div>
      </aside>
    </>
  )
}

/* ─────────────────────────────────────────────────────────────
   Barangay + household helpers
   ───────────────────────────────────────────────────────────── */

/* "Brgy. Alae", "alae", "ALAE" and "Sto. Niño"/"Santo Nino" all become the same key */
function normKey(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(brgy|barangay)\.?\s*/, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/^sto/, 'santo')
}

/* true when the two strings differ by at most one inserted / deleted / changed letter */
function withinOneEdit(a, b) {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (a.length < b.length) j++
    else { i++; j++ }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/* Display-only cleanup: "alae" -> "Alae" */
function tidy(text) {
  return String(text || '')
    .split(' ')
    .map((w) =>
      w.replace(/[^a-z]/gi, '').length > 2 && w === w.toLowerCase()
        ? w.charAt(0).toUpperCase() + w.slice(1)
        : w
    )
    .join(' ')
}

const OFFICIAL_KEYS = BARANGAY_POSITIONS.map((b) => ({ name: b.name, key: normKey(b.name) }))

/* Map whatever was typed to one of the 22 official barangays (case, "Brgy." prefix and
   one-letter typos such as "Matibugao" -> "Mantibugao" are forgiven). */
function canonicalBarangay(raw) {
  const key = normKey(raw)
  if (!key) return { key: 'unspecified', label: 'No barangay recorded', official: false }

  const exact = OFFICIAL_KEYS.find((o) => o.key === key)
  if (exact) return { key: exact.key, label: exact.name, official: true }

  if (key.length >= 5) {
    const near = OFFICIAL_KEYS.find((o) => o.key.length >= 5 && withinOneEdit(o.key, key))
    if (near) return { key: near.key, label: near.name, official: true }
  }

  return {
    key,
    label: tidy(String(raw).replace(/^\s*(brgy|barangay)\.?\s*/i, '').trim()),
    official: false,
  }
}

/* Only registered households belong in the registry. Aid is matched back to
   them by household id (with name/contact fallbacks for older records). A QR is
   released in Release aid; pending/rejected old claims are not counted here. */
const normName = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
const contactKey = (v) => (v ? `contact:${String(v).trim()}` : '')

function keysForBeneficiary(b) {
  return [
    b?.id ? `id:${b.id}` : '',
    b?.household_head ? `name:${normName(b.household_head)}` : '',
    contactKey(b?.contact_number),
    contactKey(b?.phone),
  ].filter(Boolean)
}

function keysForDistribution(d) {
  return [
    d?.household_id ? `id:${d.household_id}` : '',
    d?.household_head ? `name:${normName(d.household_head)}` : '',
    contactKey(d?.contact_primary),
  ].filter(Boolean)
}

// Aid that reached a household. Older rows have no status; newer ones can be
// confirmed, completed, approved or distributed depending on the release flow.
const SERVED_AID_STATUSES = new Set(['confirmed', 'completed', 'approved', 'distributed'])

function isServedAid(d) {
  return SERVED_AID_STATUSES.has(String(d?.status || 'confirmed').toLowerCase())
}

function buildHouseholds(beneficiaries, distributions) {
  const confirmed = distributions
    .filter(isServedAid)
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))

  return beneficiaries
    .map((b) => {
      const keys = keysForBeneficiary(b)
      const matched = confirmed.filter((d) =>
        keysForDistribution(d).some((key) => keys.includes(key))
      )
      return {
        id: b.id,
        name: b.full_name || b.household_head,
        barangay: b.barangay,
        latest: b.created_at,
        registered: true,
        items: matched.length,
        serial: matched[0]?.serial_number || '',
      }
    })
    .sort((a, b) => new Date(b.latest || 0) - new Date(a.latest || 0))
}

export default function AdminDashboard() {
  const [donations, setDonations] = useState([])
  const [beneficiaries, setBeneficiaries] = useState([])
  const [distributions, setDistributions] = useState([])
  const [inventory, setInventory] = useState([])
  const [news, setNews] = useState([])
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [mapKey, setMapKey] = useState(0) // bump to reload the map's own data

  const loadStats = useCallback(async () => {
    const [donationsRes, beneficiariesRes, distributionsRes, inventoryRes, newsRes] = await Promise.all([
      supabase.from('donations').select('*').neq('status', 'archived').order('created_at', { ascending: false }),
      supabase.from('beneficiaries').select('*').order('created_at', { ascending: false }),
      supabase.from('distributions').select('*').is('archived_at', null).order('created_at', { ascending: false }),
      supabase.from('inventory').select('id, category, item, unit, quantity_on_hand, expiration_date').order('category').order('item'),
      // Latest published news. Ignored when the news table is not set up yet.
      supabase.from('news').select('*').eq('published', true).order('created_at', { ascending: false }).limit(6),
    ])
    setDonations(donationsRes.data || [])
    setBeneficiaries(beneficiariesRes.data || [])
    setDistributions(distributionsRes.data || [])
    setInventory(inventoryRes.data || [])
    setNews(newsRes.data || [])
    setLastUpdated(new Date())
    setLoading(false)
  }, [])

  /* Load on open, then keep numbers fresh: every 30s, and whenever the tab is focused again */
  useEffect(() => {
    loadStats()
    const timer = setInterval(loadStats, 30000)
    const onFocus = () => loadStats()
    const onVisible = () => { if (document.visibilityState === 'visible') loadStats() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [loadStats])

  // Stock changes (new donation, edit, return) arrive live, so the low-stock
  // cards update without waiting for the 30s refresh.
  useRealtimeTable('inventory', loadStats)

  function refreshNow() {
    loadStats()
    setMapKey((k) => k + 1)
  }

  function scrollToMap() {
    document.getElementById('barangay-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const households = useMemo(
    () => buildHouseholds(beneficiaries, distributions),
    [beneficiaries, distributions]
  )

  /* One card per barangay, however it was typed (Alae = alae = Brgy. ALAE) */
  const barangayCards = useMemo(() => {
    const map = {}
    function ensure(raw) {
      const c = canonicalBarangay(raw)
      if (!map[c.key]) map[c.key] = { ...c, donations: 0, households: 0, aided: 0 }
      return map[c.key]
    }
    donations.forEach((d) => { ensure(d.barangay).donations += 1 })
    households.forEach((h) => {
      const r = ensure(h.barangay)
      r.households += 1
      if (h.items > 0) r.aided += 1
    })
    return Object.values(map).sort(
      (a, b) =>
        Number(b.official) - Number(a.official) ||
        b.donations + b.households - (a.donations + a.households) ||
        a.label.localeCompare(b.label)
    )
  }, [donations, households])

  const coveredCount = barangayCards.filter((c) => c.official).length

  const confirmedCount = donations.filter((d) => d.status === 'confirmed').length
  const aidedHouseholds = households.filter((h) => h.items > 0).length
  const coveragePct = Math.min(100, Math.round((coveredCount / 22) * 100))

  /* Surface stock problems on the overview instead of making staff open Inventory. */
  const outOfStockItems = inventory.filter((i) => Number(i.quantity_on_hand) <= 0)
  const lowStockItems = inventory
    .filter((i) => Number(i.quantity_on_hand) > 0 && Number(i.quantity_on_hand) <= LOW_STOCK_THRESHOLD)
    .sort((a, b) => Number(a.quantity_on_hand) - Number(b.quantity_on_hand))
  const stockAlerts = [
    ...outOfStockItems.map((i) => ({ ...i, status: 'out' })),
    ...lowStockItems.map((i) => ({ ...i, status: 'low' })),
  ]
  const expiringItems = inventory
    .filter((i) => expiryInfo(i.expiration_date)?.urgent)
    .sort((a, b) => expiryInfo(a.expiration_date).days - expiryInfo(b.expiration_date).days)

  const statCards = [
    {
      key: 'donations', label: 'Total donations recorded', short: 'Donations', value: donations.length,
      sub: `${confirmedCount} confirmed`, icon: 'donations', to: '/admin/donations',
      accent: 'var(--tone-red)', tone: 'bg-admin-light text-admin-dark',
    },
    {
      key: 'beneficiaries', label: 'Registered beneficiary households', short: 'Households', value: households.length,
      sub: `${aidedHouseholds} given aid`, icon: 'beneficiaries', to: '/admin/batches/individual',
      accent: 'var(--tone-green)', tone: 'bg-donor-light text-donor-dark',
    },
    {
      key: 'barangays', label: 'Barangays covered', short: 'Barangays', value: `${coveredCount} / 22`,
      sub: `${coveragePct}% of Manolo Fortich`, icon: 'barangay', progress: coveragePct, map: true,
      accent: 'var(--tone-blue)', tone: 'bg-beneficiary-light text-beneficiary-dark',
    },
  ]

  const now = new Date()
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  return (
    <>
      {/* ── Banner ── */}
      <div className="relative mb-4 overflow-hidden rounded-card bg-gradient-to-r from-admin-dark to-admin p-4 text-white shadow-[0_10px_30px_-14px_rgba(80,19,19,0.65)] ring-1 ring-inset ring-white/10 sm:mb-6 sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-28 h-44 w-44 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <img src={bantayayudaSeal} alt="" className="h-11 w-11 shrink-0 rounded-full bg-white/90 p-1 sm:h-14 sm:w-14" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70 sm:text-[11px]">
                {greeting}<span className="hidden sm:inline"> · {dateLabel}</span>
              </div>
              <h1 className="font-display text-lg font-bold leading-tight tracking-tight sm:text-xl">Administrator dashboard</h1>
              <p className="mt-0.5 text-[11px] text-white/75 sm:hidden">{dateLabel}</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
              <span className="h-2 w-2 animate-pulse rounded-full bg-green-300" />
              Live
              {lastUpdated && (
                <span className="font-normal text-white/75">
                  · {lastUpdated.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </span>
            <button
              onClick={refreshNow}
              className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-admin-dark shadow-sm transition hover:bg-white/90"
            >
              ↻ Refresh
            </button>
          </div>
        </div>
      </div>

      {/* ── Stat cards: shortcuts to the real pages, not duplicate panels ── */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {statCards.map((s) => {
          const card = (
            <div className="app-stat-card group p-2.5 pt-3 sm:p-4 sm:pt-4">
              <div className="app-stat-accent" style={{ background: s.accent }} />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold leading-tight text-muted sm:text-[11px]">
                    <span className="sm:hidden">{s.short}</span>
                    <span className="hidden sm:inline">{s.label}</span>
                  </div>
                  <div className="mt-0.5 text-xl font-bold leading-none text-ink sm:mt-1 sm:text-2xl">{loading ? '…' : s.value}</div>
                  <div className="mt-1 hidden text-[10px] font-semibold sm:block" style={{ color: s.accent }}>
                    {loading ? '' : s.sub}
                  </div>
                </div>
                <div className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:flex ${s.tone}`}>
                  <Icon path={icons[s.icon]} className="h-4 w-4" />
                </div>
              </div>

              {s.progress != null && (
                <div className="mt-2 hidden h-1 overflow-hidden rounded-full bg-line-soft sm:block">
                  <div className="h-full rounded-full transition-all" style={{ width: `${s.progress}%`, background: s.accent }} />
                </div>
              )}

              <div className="mt-1.5 flex items-center justify-between text-[9px] font-bold text-admin-dark sm:mt-2 sm:text-[10px]">
                <span className="sm:hidden" style={{ color: s.accent }}>
                  {loading ? '' : s.sub.replace(' of Manolo Fortich', '').replace(' given aid', ' aided')}
                </span>
                <span className="hidden sm:inline">{s.map ? 'View map' : 'Open page'}</span>
                <span aria-hidden="true">→</span>
              </div>
            </div>
          )

          return s.to ? (
            <Link key={s.key} to={s.to} className="group block">{card}</Link>
          ) : (
            <button key={s.key} type="button" onClick={scrollToMap} className="group block w-full text-left">
              {card}
            </button>
          )
        })}
      </div>
      <div className="mx-auto mt-2 w-fit rounded-lg border border-line bg-white/85 px-3 py-1 text-center text-[11px] font-semibold text-muted sm:hidden">
        Tap cards to open pages.
      </div>

      {/* ── News: the same slides donors see ── */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">News</h2>
          <Link to="/admin/news" className="text-[11px] font-bold text-admin-dark hover:underline">
            Manage news →
          </Link>
        </div>
        {news.length > 0 ? (
          <NewsCarousel items={news} />
        ) : (
          <Card className="p-4 text-xs text-muted">
            No news posted yet.{' '}
            <Link to="/admin/news" className="font-bold text-admin-dark hover:underline">
              Post the first update
            </Link>{' '}
            to show it on the donor dashboard.
          </Card>
        )}
      </div>

      {/* ── Stock alerts: same ≤10 cutoff as the Inventory and Reports pages ── */}
      <Card className="mt-4 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-soft pb-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-warn-bg text-warn-text">
              <Icon path={icons.inventory} className="h-4 w-4" />
            </span>
            Stock alerts
            {!loading && (stockAlerts.length > 0 || expiringItems.length > 0) && (
              <span className="rounded-full bg-warn-bg px-2 py-0.5 text-[11px] font-bold text-warn-text">
                {new Set([...stockAlerts, ...expiringItems].map((i) => i.id)).size} need attention
              </span>
            )}
          </div>
          <Link
            to="/admin/inventory"
            className="text-[11px] font-bold text-admin-dark hover:underline"
          >
            Open inventory →
          </Link>
        </div>

        {loading ? (
          <div className="rounded-lg border border-line bg-cream/60 px-3 py-2.5 text-xs font-semibold text-muted">
            Loading stock…
          </div>
        ) : stockAlerts.length === 0 && expiringItems.length === 0 ? (
          <div className="rounded-lg border border-donor-border bg-donor-light px-3 py-2.5 text-xs font-semibold text-donor-dark">
            No low-stock or expiring items.
          </div>
        ) : (
          <>
            {stockAlerts.length > 0 && (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2 sm:max-w-sm">
                  <div className="rounded-lg border border-warn-border bg-warn-bg px-3 py-2">
                    <div className="text-[11px] font-semibold text-warn-text">Low stock ({LOW_STOCK_THRESHOLD} or fewer)</div>
                    <div className="mt-1 text-xl font-bold leading-none text-warn-text">{lowStockItems.length}</div>
                  </div>
                  <div className="rounded-lg border border-admin-border bg-admin-light px-3 py-2">
                    <div className="text-[11px] font-semibold text-admin-dark">Out of stock</div>
                    <div className="mt-1 text-xl font-bold leading-none text-admin-dark">{outOfStockItems.length}</div>
                  </div>
                </div>

                <div className="divide-y divide-line-soft rounded-lg border border-line-soft bg-white/70">
                  {stockAlerts.slice(0, 5).map((i) => {
                    const out = i.status === 'out'
                    return (
                      <div key={i.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-ink">{i.item}</div>
                          <div className="text-[11px] text-faint">{i.category || 'Uncategorized'}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className={`text-xs font-bold ${out ? 'text-admin-dark' : 'text-warn-text'}`}>
                            {Number(i.quantity_on_hand)} {i.unit || ''}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              out ? 'bg-admin-light text-admin-dark' : 'bg-warn-bg text-warn-text'
                            }`}
                          >
                            {out ? 'Out of stock' : 'Low stock'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {stockAlerts.length > 5 && (
                  <Link
                    to="/admin/inventory"
                    className="mt-2 inline-block rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-admin-dark transition hover:border-admin hover:bg-admin-light"
                  >
                    +{stockAlerts.length - 5} more in Inventory →
                  </Link>
                )}
              </>
            )}

            {expiringItems.length > 0 && (
              <div className="mt-3 border-t border-line-soft pt-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-warn-text">
                  Expiring soon (within {EXPIRY_WARNING_DAYS} days)
                </p>
                <div className="flex flex-wrap gap-2">
                  {expiringItems.slice(0, 5).map((i) => {
                    const info = expiryInfo(i.expiration_date)
                    return (
                      <span
                        key={i.id}
                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${
                          info.expired ? 'border-admin-border bg-admin-light text-admin-dark' : 'border-warn-border bg-warn-bg text-warn-text'
                        }`}
                      >
                        <span className="font-bold">{i.item}</span>
                        <span className="opacity-80">{info.label}</span>
                      </span>
                    )
                  })}
                </div>
                {expiringItems.length > 5 && (
                  <Link
                    to="/admin/inventory"
                    className="mt-2 inline-block rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-admin-dark transition hover:border-admin hover:bg-admin-light"
                  >
                    +{expiringItems.length - 5} more in Inventory →
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      <Card id="barangay-map" className="mt-4 p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2.5 border-b border-line-soft pb-3 text-sm font-bold text-ink">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-admin-light text-admin-dark">
            <Icon path={icons.barangay} className="h-4 w-4" />
          </span>
          Barangay aid map — Manolo Fortich, Bukidnon
        </div>
        <BarangayMap key={mapKey} height="280px" privacy="full" refreshKey={lastUpdated?.getTime() || 0} />
        <div className="mt-3 rounded-lg border border-beneficiary-border bg-beneficiary-light/70 px-3 py-2 text-[11px] font-semibold text-beneficiary-dark">
          Tap a pin for households, donations, and aid. Tap Served or Underserved above the map to jump to a barangay.
        </div>
      </Card>
    </>
  )
}