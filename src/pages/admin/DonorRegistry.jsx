import { useMemo, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import { supabase } from '../../lib/supabase.js'

function fmtDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}
const nameKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New (7 days)' },
  { key: 'dupe', label: 'Same name' },
]

/**
 * Lists EVERY registered donor account (not only those who already donated),
 * so staff can see who signed up and when.
 *
 * This is the registry only: it does not show what a donor gave. Donation
 * details live in the Donors tab of the Reports page.
 *
 * Props:
 *   donors -> rows from profiles where role = 'donor'
 */
export default function DonorRegistry({ donors = [], donorBarangays = {} }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [openBarangays, setOpenBarangays] = useState(() => new Set())
  // Archived donors are hidden right away, without reloading the whole page.
  const [archivedIds, setArchivedIds] = useState(() => new Set())
  const [confirmArchive, setConfirmArchive] = useState(null)
  const [archivingId, setArchivingId] = useState(null)
  const [notice, setNotice] = useState('')
  const [archiveError, setArchiveError] = useState('')

  const activeDonors = useMemo(
    () => donors.filter((d) => !d.archived_at && !archivedIds.has(d.id)),
    [donors, archivedIds]
  )

  const rows = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    const nameCounts = {}
    activeDonors.forEach((d) => {
      const k = nameKey(d.full_name || (d.email ? d.email.split('@')[0] : ''))
      if (k) nameCounts[k] = (nameCounts[k] || 0) + 1
    })

    return activeDonors
      .map((d) => {
        const name = d.full_name || (d.email ? d.email.split('@')[0] : 'Unnamed donor')
        const k = nameKey(name)
        return {
          id: d.id,
          name,
          email: d.email || '',
          registered: d.created_at || null,
          type: d.donor_type || '',
          // Profiles do not store a barangay, so fall back to the barangay on
          // their donation records (where the donation came from).
          barangay: d.barangay || donorBarangays[d.id] || '',
          isNew: d.created_at ? new Date(d.created_at).getTime() >= weekAgo : false,
          sameName: k ? nameCounts[k] > 1 : false,
        }
      })
      .sort(
        (a, b) =>
          new Date(b.registered || 0) - new Date(a.registered || 0) || a.name.localeCompare(b.name)
      )
  }, [activeDonors, donorBarangays])

  const stats = useMemo(
    () => ({
      total: rows.length,
      fresh: rows.filter((r) => r.isNew).length,
      dupe: rows.filter((r) => r.sameName).length,
    }),
    [rows]
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter === 'new' && !r.isNew) return false
      if (filter === 'dupe' && !r.sameName) return false
      if (!q) return true
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.barangay.toLowerCase().includes(q)
      )
    })
  }, [rows, search, filter])

  /* Group donors by barangay so a long registry stays readable. */
  const grouped = useMemo(() => {
    const map = new Map()
    visible.forEach((r) => {
      const label = r.barangay || 'No barangay'
      const key = label.trim().toLowerCase()
      if (!map.has(key)) map.set(key, { key, label, rows: [] })
      map.get(key).rows.push(r)
    })
    return [...map.values()].sort((a, b) => {
      if (a.label === 'No barangay') return 1
      if (b.label === 'No barangay') return -1
      return a.label.localeCompare(b.label)
    })
  }, [visible])

  const searchActive = search.trim().length > 0 || filter !== 'all'
  const isOpen = (key) => searchActive || openBarangays.has(key)
  function toggleBarangay(key) {
    setOpenBarangays((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  async function archiveDonor(row) {
    setArchivingId(row.id)
    setArchiveError('')
    const { data, error } = await supabase
      .from('profiles')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', row.id)
      .select('id')
    setArchivingId(null)
    setConfirmArchive(null)

    if (error || !data || data.length === 0) {
      setArchiveError(
        error
          ? /archived_at|column/i.test(error.message || '')
            ? 'Archiving is not set up in the database yet. Run supabase/migrations/20261210_donor_archive.sql in the Supabase SQL Editor.'
            : `Could not archive: ${error.message}`
          : 'Nothing was archived. Check that your account still has admin access.'
      )
      return
    }

    setArchivedIds((prev) => new Set(prev).add(row.id))
    setNotice(`${row.name} archived. Restore it from the Archive tab.`)
  }

  const tiles = [
    { label: 'Registered donors', value: stats.total, accent: 'var(--tone-blue)' },
    { label: 'New this week', value: stats.fresh, accent: 'var(--tone-teal)' },
    { label: 'Same name', value: stats.dupe, accent: 'var(--tone-amber)' },
  ]

  return (
    <Card className="mb-4 p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-ink">Donor list</h2>
      </div>
      <p className="mb-4 text-[11px] text-faint">
        Registered donor accounts, newest first. This is the registry only — what each donor gave is in the Donors tab.
        Not affected by the date filter above.
      </p>

      {notice && (
        <div className="mb-3 rounded-lg bg-beneficiary-light px-3 py-2 text-[11px] font-semibold text-beneficiary-dark">
          ✓ {notice}
        </div>
      )}
      {archiveError && (
        <div className="mb-3 rounded-lg bg-warn-bg px-3 py-2 text-[11px] font-semibold text-warn-text">{archiveError}</div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <div
            key={t.label}
            className="rounded-xl bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,0.08)]"
            style={{ borderTop: `3px solid ${t.accent}` }}
          >
            <div className="text-[11px] text-faint">{t.label}</div>
            <div className="mt-0.5 text-2xl font-extrabold text-ink">{t.value}</div>
          </div>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or barangay"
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
              {f.label}
              {f.key === 'dupe' && stats.dupe > 0 ? ` · ${stats.dupe}` : ''}
            </button>
          ))}
        </div>
      </div>

      {stats.dupe > 0 && filter !== 'dupe' && (
        <div className="mb-3 rounded-lg bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
          ⚠ {stats.dupe} accounts share a name with another donor. Check the emails to tell them apart.
        </div>
      )}

      {visible.length === 0 ? (
        <p className="py-6 text-center text-xs text-faint">
          {rows.length === 0 ? 'No donors have registered yet.' : 'No donors match your search.'}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-muted">
              {grouped.length} barangay{grouped.length === 1 ? '' : 's'}
              {searchActive ? ' · showing matches' : ''}
            </p>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setOpenBarangays(new Set(grouped.map((g) => g.key)))}
                className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-admin-dark hover:border-admin">
                Expand all
              </button>
              <button type="button" onClick={() => setOpenBarangays(new Set())}
                className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-muted hover:border-admin hover:text-admin-dark">
                Collapse all
              </button>
            </div>
          </div>

          {grouped.map((group) => {
            const opened = isOpen(group.key)
            return (
              <div key={group.key} className="overflow-hidden rounded-xl border border-line-soft">
                <button type="button" onClick={() => toggleBarangay(group.key)}
                  className="flex w-full items-center justify-between gap-2 bg-line-soft/30 px-4 py-2.5 text-left transition hover:bg-line-soft/50">
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-bold text-ink">
                      {group.label === 'No barangay' ? group.label : `Brgy. ${group.label}`}
                    </span>
                    <span className="block text-[10px] text-faint">
                      {group.rows.length} donor{group.rows.length === 1 ? '' : 's'}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] font-bold text-admin-dark">
                    {opened ? 'Hide ▲' : 'Show ▼'}
                  </span>
                </button>

                {opened && (
                  <div className="divide-y divide-line-soft">
          {group.rows.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={r.name} size="sm" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-bold capitalize text-ink">{r.name}</span>
                    {r.isNew && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{ background: 'var(--tone-teal-soft)', color: 'var(--tone-teal)' }}
                      >
                        NEW
                      </span>
                    )}
                    {r.sameName && (
                      <span className="rounded-full bg-warn-bg px-2 py-0.5 text-[10px] font-bold text-warn-text">
                        SAME NAME
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[11px] text-faint">{r.email || 'No email on file'}</div>
                  <div className="text-[11px] text-faint">
                    Registered: {r.registered ? fmtDateTime(r.registered) : '—'}
                  </div>
                  {(r.type || r.barangay) && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {r.type && (
                        <span className="rounded-full bg-admin-light px-2 py-0.5 text-[10px] font-semibold capitalize text-admin-dark">
                          {r.type}
                        </span>
                      )}
                      {r.barangay && (
                        <span className="rounded-full bg-line-soft px-2 py-0.5 text-[10px] font-semibold text-muted">
                          Brgy. {r.barangay}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                {confirmArchive === r.id ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-admin-dark">Archive?</span>
                    <button
                      onClick={() => archiveDonor(r)}
                      disabled={archivingId === r.id}
                      className="rounded-lg bg-admin px-2.5 py-1 text-[10px] font-bold text-white hover:bg-admin-dark disabled:opacity-50"
                    >
                      {archivingId === r.id ? 'Archiving…' : 'Yes'}
                    </button>
                    <button
                      onClick={() => setConfirmArchive(null)}
                      className="rounded-lg px-2 py-1 text-[10px] font-semibold text-faint hover:text-ink"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmArchive(r.id)}
                    className="no-print rounded-lg border border-line-soft px-2.5 py-1 text-[10px] font-bold text-muted hover:border-admin hover:text-admin-dark"
                  >
                    Archive
                  </button>
                )}
              </div>
            </div>
          ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
