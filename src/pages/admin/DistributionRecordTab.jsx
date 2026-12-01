import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { supabase } from '../../lib/supabase.js'
import { printArea, usePrintArea } from '../../lib/print.js'

const MIGRATION = 'supabase/migrations/20261201_verified_assigned_aid.sql'

const inputClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-xs text-ink outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/15'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const icons = {
  record: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h4" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 5v6h-6" /></>,
  print: <><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="9" rx="2" /><path d="M7 14h10v7H7z" /></>,
  download: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 20h16" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function dayKey(iso) {
  return String(iso || '').slice(0, 10)
}

function householdKey(row) {
  return row.household_id || `name:${String(row.household_head || '').trim().toLowerCase()}`
}

function toCsv(rows, columns) {
  const header = columns.map((c) => `"${c.label}"`).join(',')
  const body = rows
    .map((row) =>
      columns
        .map((c) => `"${String(row[c.key] ?? '').replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\n')
  return `${header}\n${body}`
}

function downloadCsv(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function Detail({ label, value, mono }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-bold uppercase tracking-wide text-faint">{label}</div>
      <div className={`break-words text-xs font-semibold text-ink ${mono ? 'font-mono' : ''}`}>{value}</div>
    </div>
  )
}

/**
 * One row per QR that staff actually handed over. Aid that is only assigned
 * (QR not yet scanned in Release aid) is deliberately excluded: this page is
 * the record of what was distributed, not what is still waiting to be given.
 */
export default function DistributionRecordTab() {
  const [rows, setRows] = useState([])
  const [batches, setBatches] = useState([])
  const [staff, setStaff] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [batchError, setBatchError] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [batchFilter, setBatchFilter] = useState('all')
  const [barangayFilter, setBarangayFilter] = useState('all')
  const [search, setSearch] = useState('')
  const rootRef = useRef(null)
  usePrintArea(rootRef)

  async function load(showSpinner = false) {
    if (showSpinner) setLoading(true)
    setError('')
    const [distRes, batchRes, staffRes] = await Promise.all([
      supabase
        .from('distributions')
        .select('*')
        .not('released_at', 'is', null)
        .order('released_at', { ascending: false })
        .limit(1000),
      supabase
        .from('batches')
        .select('id, batch_number, name, barangay, distribution_date, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('profiles').select('id, full_name, email').limit(500),
    ])

    if (distRes.error) {
      const message = String(distRes.error.message || '')
      setError(/released_at|released_by|column/i.test(message)
        ? `Database setup is missing. Run ${MIGRATION} in the Supabase SQL Editor, then reload this page.`
        : message || 'Could not load the distribution record. Check your connection and try again.')
      setRows([])
    } else {
      setRows((distRes.data || []).filter((d) => !d.archived_at))
    }
    if (batchRes.error) {
      setBatchError('Batch names could not be loaded; batch numbers may show as unavailable.')
      setBatches([])
    } else {
      setBatchError('')
      setBatches(batchRes.data || [])
    }
    setStaff(Object.fromEntries((staffRes.data || []).map((p) => [p.id, p])))
    setLoading(false)
  }

  useEffect(() => { load(true) }, [])

  const batchById = useMemo(
    () => Object.fromEntries(batches.map((b) => [b.id, b])),
    [batches]
  )

  function batchLabel(id) {
    if (!id) return 'Walk-in aid'
    const b = batchById[id]
    return b ? `${b.batch_number} · ${b.name}` : 'Batch record unavailable'
  }

  function staffName(id) {
    const p = staff[id]
    return p?.full_name || p?.email || '—'
  }

  const barangays = useMemo(() => {
    const names = new Set()
    rows.forEach((d) => { if (d.barangay) names.add(String(d.barangay).trim()) })
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((d) => {
      const day = dayKey(d.released_at)
      if (dateFrom && day < dateFrom) return false
      if (dateTo && day > dateTo) return false
      if (batchFilter === 'walkin' && d.batch_id) return false
      if (batchFilter !== 'all' && batchFilter !== 'walkin' && d.batch_id !== batchFilter) return false
      if (barangayFilter !== 'all' && String(d.barangay || '').trim() !== barangayFilter) return false
      if (!q) return true
      return [
        d.item, d.category, d.household_head, d.barangay, d.serial_number,
        batchLabel(d.batch_id), staffName(d.released_by),
      ].some((value) => String(value || '').toLowerCase().includes(q))
    })
  }, [rows, dateFrom, dateTo, batchFilter, barangayFilter, search, batchById, staff])

  /* The "what was distributed" summary: quantities are added per item + unit,
     never across different units. */
  const givenByItem = useMemo(() => {
    const map = new Map()
    filtered.forEach((d) => {
      const key = `${d.category || 'Uncategorized'}|${d.item || 'Item'}|${d.unit || ''}`
      if (!map.has(key)) {
        map.set(key, {
          key,
          category: d.category || 'Uncategorized',
          item: d.item || 'Item',
          unit: d.unit || '',
          quantity: 0,
          records: 0,
          households: new Set(),
        })
      }
      const entry = map.get(key)
      entry.quantity += Number(d.quantity) || 0
      entry.records += 1
      entry.households.add(householdKey(d))
    })
    return [...map.values()].sort((a, b) => b.quantity - a.quantity || a.item.localeCompare(b.item))
  }, [filtered])

  const householdsServed = useMemo(
    () => new Set(filtered.map(householdKey)).size,
    [filtered]
  )

  function applyQuickRange(kind) {
    const now = new Date()
    const toISODate = (d) => d.toISOString().slice(0, 10)
    if (kind === 'today') {
      const t = toISODate(now)
      setDateFrom(t)
      setDateTo(t)
    } else if (kind === 'week') {
      const start = new Date(now)
      start.setDate(start.getDate() - 6)
      setDateFrom(toISODate(start))
      setDateTo(toISODate(now))
    } else if (kind === 'month') {
      setDateFrom(toISODate(new Date(now.getFullYear(), now.getMonth(), 1)))
      setDateTo(toISODate(now))
    } else {
      setDateFrom('')
      setDateTo('')
    }
  }

  function resetFilters() {
    setDateFrom('')
    setDateTo('')
    setBatchFilter('all')
    setBarangayFilter('all')
    setSearch('')
  }

  function exportCsv() {
    const csv = toCsv(
      filtered.map((d) => ({
        released_at: fmtDateTime(d.released_at),
        serial_number: d.serial_number,
        household_head: d.household_head,
        barangay: d.barangay,
        batch: d.batch_id ? batchLabel(d.batch_id) : 'Walk-in aid',
        category: d.category,
        item: d.item,
        quantity: d.quantity,
        unit: d.unit,
        released_by: staffName(d.released_by),
        recorded_at: fmtDateTime(d.created_at),
      })),
      [
        { key: 'released_at', label: 'Date released' },
        { key: 'serial_number', label: 'QR code' },
        { key: 'household_head', label: 'Household' },
        { key: 'barangay', label: 'Barangay' },
        { key: 'batch', label: 'Batch' },
        { key: 'category', label: 'Category' },
        { key: 'item', label: 'Item' },
        { key: 'quantity', label: 'Quantity' },
        { key: 'unit', label: 'Unit' },
        { key: 'released_by', label: 'Released by' },
        { key: 'recorded_at', label: 'Aid recorded at' },
      ]
    )
    downloadCsv(`distribution_record_${dateFrom || 'all'}_${dateTo || 'all'}.csv`, csv)
  }

  const summaryCards = [
    { label: 'Released records', value: filtered.length, tone: 'text-admin-dark' },
    { label: 'Households served', value: householdsServed, tone: 'text-beneficiary-dark' },
    { label: 'Different items', value: givenByItem.length, tone: 'text-donor-dark' },
    { label: 'In a batch', value: filtered.filter((d) => d.batch_id).length, tone: 'text-warn-text' },
  ]

  return (
    <div ref={rootRef} className="print-root">
      <PageBanner
        title="Distribution record"
        description="What was actually handed over: item, quantity, household, batch, date and releasing staff."
        icon={<Icon path={icons.record} className="h-6 w-6" />}
        className="no-print mb-4"
      >
        <Link
          to="/admin/distribution"
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-white/25"
        >
          Release aid
        </Link>
        <button
          type="button"
          onClick={exportCsv}
          disabled={loading || filtered.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon path={icons.download} className="h-4 w-4" /> Export CSV
        </button>
        <button
          type="button"
          onClick={() => printArea(rootRef.current)}
          disabled={loading || filtered.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-bold text-admin-dark shadow transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon path={icons.print} className="h-4 w-4" /> Print
        </button>
      </PageBanner>

      <Card className="no-print mb-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[150px] flex-1">
            <label className="mb-1 block text-[11px] font-bold text-ink">Search</label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Item, household, QR code, batch or staff"
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink">Date from</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink">Date to</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink">Batch</label>
            <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className={inputClass}>
              <option value="all">All batches</option>
              <option value="walkin">Walk-in aid (no batch)</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.batch_number} · {b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-ink">Barangay</label>
            <select value={barangayFilter} onChange={(e) => setBarangayFilter(e.target.value)} className={inputClass}>
              <option value="all">All barangays</option>
              {barangays.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs font-bold text-admin-dark hover:bg-line-soft"
          >
            <Icon path={icons.refresh} className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-faint">Quick dates:</span>
          {[
            { key: 'day', label: 'Day' },
            { key: 'week', label: 'Weekly' },
            { key: 'month', label: 'Monthly' },
            { key: 'all', label: 'All' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => applyQuickRange(opt.key)}
              className="rounded-full bg-line-soft px-3 py-1.5 text-[11px] font-bold text-muted transition hover:bg-admin-light hover:text-admin-dark"
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={resetFilters}
            className="ml-auto text-[11px] font-bold text-admin-dark hover:underline"
          >
            Clear filters
          </button>
        </div>
      </Card>

      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-warn-bg px-4 py-2.5 text-xs font-semibold text-warn-text">{error}</div>
      )}
      {batchError && (
        <p className="no-print mb-3 text-[11px] font-semibold text-warn-text">{batchError}</p>
      )}

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {summaryCards.map((s) => (
          <Card key={s.label} className="p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">{s.label}</div>
            <div className={`mt-1 text-xl font-extrabold ${s.tone}`}>{loading ? '…' : s.value}</div>
          </Card>
        ))}
      </div>

      <Card className="mb-3 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line-soft pb-2.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-beneficiary-light text-beneficiary-dark">
              <Icon path={icons.gift} className="h-4 w-4" />
            </span>
            What was distributed
          </h2>
          <span className="text-[11px] font-semibold text-faint">
            Totals are counted from released records in the current filter
          </span>
        </div>
        {loading ? (
          <p className="text-xs text-faint">Loading records…</p>
        ) : givenByItem.length === 0 ? (
          <p className="text-xs text-faint">No released aid matches these filters.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {givenByItem.map((g) => (
              <div key={g.key} className="flex items-center justify-between gap-3 rounded-lg border border-line-soft bg-white px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{g.item}</p>
                  <p className="text-[11px] text-faint">
                    {g.category} · {g.records} record{g.records === 1 ? '' : 's'} · {g.households.size} household{g.households.size === 1 ? '' : 's'}
                  </p>
                </div>
                <span className="shrink-0 rounded-lg bg-beneficiary-light px-3 py-1.5 text-sm font-extrabold text-beneficiary-dark">
                  {g.quantity} {g.unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-ink">Released aid records</h2>
        <p className="text-[11px] text-faint">
          {loading ? 'Loading…' : `${filtered.length} record${filtered.length === 1 ? '' : 's'} · latest first`}
        </p>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-xl bg-line-soft" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-bold text-ink">No distribution records yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-faint">
            Records appear here after a QR is scanned in Release aid. Aid that is only assigned is still waiting to be given.
          </p>
          <Link to="/admin/distribution" className="mt-3 inline-block text-xs font-bold text-admin-dark hover:underline">
            Open Release aid →
          </Link>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((d) => (
            <div key={d.id} className="rounded-xl border border-line-soft bg-white p-3.5 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-6 w-1.5 shrink-0 rounded-full bg-beneficiary" />
                    <h3 className="truncate text-sm font-bold text-ink">{d.item || 'Aid item'}</h3>
                    <span className="rounded-md bg-beneficiary-light px-2 py-0.5 text-xs font-extrabold text-beneficiary-dark">
                      {d.quantity ?? '—'} {d.unit || ''}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-faint">
                    {d.category || 'Uncategorized'} · Released {fmtDateTime(d.released_at)}
                  </p>
                </div>
                <span className="font-mono text-[10px] font-bold text-muted">{d.serial_number || 'No code'}</span>
              </div>
              <div className="mt-3 grid gap-2 border-t border-line-soft pt-3 sm:grid-cols-2 lg:grid-cols-4">
                <Detail label="Household" value={d.household_head || '—'} />
                <Detail label="Barangay" value={d.barangay ? `Brgy. ${d.barangay}` : '—'} />
                <Detail label="Batch" value={batchLabel(d.batch_id)} />
                <Detail label="Released by" value={staffName(d.released_by)} />
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="mt-3 text-[11px] text-faint">
        Only confirmed hand-over records are listed. Archived records stay in the Archive tab. Showing the latest 1,000 released records.
      </p>
    </div>
  )
}
