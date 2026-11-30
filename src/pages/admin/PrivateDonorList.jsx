import { useEffect, useMemo, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import { supabase } from '../../lib/supabase.js'
import { maskedDonorLabel } from '../../lib/donorDisplay.js'

const norm = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'enabled', label: 'Enabled' },
  { key: 'disabled', label: 'Disabled' },
]

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

/**
 * Admin-only control for private donations. A private donor is hidden from the
 * public feed by default. Staff can enable it here so it can be picked as the
 * donation source when assigning aid — the list shows only the first initial.
 *
 * Donations are grouped by registered donor id, or by name for donations that
 * were recorded without an account link, so one toggle controls every gift
 * from the same private donor.
 */
export default function PrivateDonorList() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [busyKey, setBusyKey] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    const { data, error: loadError } = await supabase
      .from('donations')
      .select('id, donor_id, donor_name, item, quantity, unit, barangay, claim_list_visible, created_at')
      .eq('is_private', true)
      .eq('status', 'confirmed')
      .order('created_at', { ascending: false })
    if (loadError) setError('Could not load private donors. Check your connection and try again.')
    else setRows(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const groups = useMemo(() => {
    const byKey = new Map()
    rows.forEach((d) => {
      const nameKey = norm(d.donor_name)
      const key = d.donor_id
        ? `user:${d.donor_id}`
        : nameKey
          ? `name:${nameKey}`
          : `row:${d.id}`
      const group = byKey.get(key) || {
        key,
        ids: [],
        donations: [],
        name: d.donor_name || 'Anonymous donor',
        barangay: d.barangay || '',
        enabled: false,
      }
      group.ids.push(d.id)
      group.donations.push(d)
      group.enabled = group.enabled || !!d.claim_list_visible
      if (!group.barangay && d.barangay) group.barangay = d.barangay
      byKey.set(key, group)
    })
    return [...byKey.values()]
      .map((g) => ({
        ...g,
        latest: g.donations.reduce(
          (latest, d) => (!latest || new Date(d.created_at) > new Date(latest) ? d.created_at : latest),
          null
        ),
        items: [...new Set(g.donations.map((d) => d.item).filter(Boolean))],
      }))
      .sort((a, b) => (new Date(b.latest) || 0) - (new Date(a.latest) || 0))
  }, [rows])

  const counts = useMemo(
    () => ({
      all: groups.length,
      enabled: groups.filter((g) => g.enabled).length,
      disabled: groups.filter((g) => !g.enabled).length,
    }),
    [groups]
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return groups.filter((g) => {
      if (filter === 'enabled' && !g.enabled) return false
      if (filter === 'disabled' && g.enabled) return false
      if (!q) return true
      return [g.name, g.barangay, ...g.items].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    })
  }, [groups, filter, search])

  async function toggle(group) {
    const next = !group.enabled
    setBusyKey(group.key)
    setNotice('')
    setError('')
    const { error: saveError } = await supabase
      .from('donations')
      .update({ claim_list_visible: next })
      .in('id', group.ids)
    setBusyKey(null)
    if (saveError) {
      setError(saveError.message || 'Could not update this donor.')
      return
    }
    setRows((prev) =>
      prev.map((d) => (group.ids.includes(d.id) ? { ...d, claim_list_visible: next } : d))
    )
    setNotice(
      next
        ? `${group.name} is now enabled as an aid source. Staff will see ${maskedDonorLabel(group.name)} only.`
        : `${group.name} was disabled and no longer appears in the aid assignment list.`
    )
  }

  return (
    <Card className="mb-3 p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-ink">Private donor list</h2>
        <span className="text-[11px] font-semibold text-faint">
          {counts.enabled} enabled · {counts.disabled} disabled
        </span>
      </div>
      <p className="mb-3 text-[11px] text-faint">
        Choose which private donors staff may select as the source of assigned aid.
        Enabled donors appear only as the first letter of their name.
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search private donor, barangay, or item"
          className="min-w-[200px] flex-1 rounded-lg border border-line bg-white px-3 py-2 text-xs outline-none focus:border-admin"
        />
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                filter === f.key
                  ? 'border-admin bg-admin text-white'
                  : 'border-line-soft bg-white text-muted hover:border-admin hover:text-admin-dark'
              }`}
            >
              {f.label} · {counts[f.key]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="mb-3 rounded-lg bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">{error}</p>
      )}
      {notice && (
        <p className="mb-3 rounded-lg border border-beneficiary-border bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">
          {notice}
        </p>
      )}
      {loading && <p className="text-xs text-faint">Loading private donors…</p>}
      {!loading && visible.length === 0 && (
        <p className="rounded-lg bg-line-soft/50 px-3 py-2 text-xs text-faint">
          {groups.length ? 'No private donors match this search.' : 'No confirmed private donations yet.'}
        </p>
      )}

      <div className="grid gap-2 md:grid-cols-2">
        {visible.map((g) => (
          <div
            key={g.key}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-3 py-2.5"
          >
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-ink">{g.name}</div>
              <div className="mt-0.5 truncate text-[11px] text-faint">
                {g.barangay || 'No barangay'} · {g.donations.length} donation{g.donations.length === 1 ? '' : 's'} ·{' '}
                {g.items.slice(0, 3).join(', ') || 'No item'} · {fmtDate(g.latest)}
              </div>
              <div className="mt-0.5 text-[10px] font-semibold text-admin-dark">
                {g.enabled ? `Shown as ${maskedDonorLabel(g.name)}` : 'Hidden from the aid assignment list'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggle(g)}
              disabled={busyKey === g.key}
              aria-pressed={g.enabled}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white transition disabled:opacity-50 ${
                g.enabled ? 'bg-admin-dark hover:bg-black' : 'bg-admin hover:bg-admin-dark'
              }`}
            >
              {busyKey === g.key ? 'Saving…' : g.enabled ? 'Disable' : 'Enable'}
            </button>
          </div>
        ))}
      </div>
    </Card>
  )
}
