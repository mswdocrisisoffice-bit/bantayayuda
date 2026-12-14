import { useEffect, useMemo, useRef, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import Button from '../../components/ui/Button.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { CATEGORIES } from './DonationsTab.jsx'
import { UNITS } from '../../lib/units.js'
import ReportCharts from './ReportCharts.jsx'
import DonorRegistry from './DonorRegistry.jsx'
import PrivateDonorList from './PrivateDonorList.jsx'
import PrintableReport from './PrintableReport.jsx'
import { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'
import {
  createHouseholdBarangayLookup,
  normalizeBarangayName,
  resolveDistributionBarangay,
} from '../../lib/barangay.js'
import { printArea, usePrintArea } from '../../lib/print.js'
import { supabase } from '../../lib/supabase.js'

function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

/* Claimed = the QR was scanned and the item handed over (released_at set).
   Unclaimed = assigned in Individual aid / Batch distribution but not released. */
function claimStatus(row) {
  return row?.released_at ? 'Claimed' : 'Unclaimed'
}

const LOW_STOCK_THRESHOLD = 10

/* ── Small inline icons used by the page header, stat cards and tabs ── */
function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}
const icons = {
  chart: <><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>,
  print: <><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="9" rx="2" /><path d="M7 14h10v7H7z" /></>,
  download: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 20h16" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  gift: <><path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" /><path d="M2 7h20v5H2z" /><path d="M12 22V7" /><path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" /><path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" /></>,
  truck: <><path d="M1 6h13v10H1z" /><path d="M14 9h4l3 3v4h-7" /><circle cx="6" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  box: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></>,
  map: <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  idcard: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2" /><path d="M6 16c0-1.7 1.3-3 3-3s3 1.3 3 3M14 10h4M14 14h4" /></>,
  shield: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
  archive: <><rect x="2.5" y="4" width="19" height="4.5" rx="1" /><path d="M4 8.5V19a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8.5" /><path d="M10 12.5h4" /></>,
}

/* Numbers count up when they change: a small dynamic effect for the summary cards */
function CountUp({ value }) {
  const [shown, setShown] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    const target = Number(value) || 0
    const from = prev.current
    const start = performance.now()
    const duration = 650
    let raf
    function tick(now) {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(from + (target - from) * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
      else prev.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{shown.toLocaleString()}</>
}

const QUICK_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'This month' },
  { key: 'all', label: 'All time' },
]

/* From/To (YYYY-MM-DD) that each quick button stands for, so the active one can be highlighted */
function quickDates(kind) {
  const now = new Date()
  const iso = (d) => d.toISOString().slice(0, 10)
  if (kind === 'today') return { from: iso(now), to: iso(now) }
  if (kind === 'yesterday') {
    const y = new Date(now)
    y.setDate(y.getDate() - 1)
    return { from: iso(y), to: iso(y) }
  }
  if (kind === 'week') {
    const start = new Date(now)
    start.setDate(start.getDate() - 6)
    return { from: iso(start), to: iso(now) }
  }
  if (kind === 'month') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) }
  return { from: '', to: '' }
}

/* ── CSV export (built-in, no extra library) ── */
function csvCell(value) {
  const s = value == null ? '' : String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function downloadCsv(filename, header, rows) {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(','))
  // The BOM keeps ñ / á and other Filipino characters readable in Excel.
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function dayKey(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ── Summary helpers (the Days view runs Monday → Sunday) ── */
function startOfWeek(date) {
  const x = new Date(date)
  x.setHours(0, 0, 0, 0)
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

function addDays(date, days) {
  const x = new Date(date)
  x.setDate(x.getDate() + days)
  return x
}

function weekLabel(start) {
  const end = addDays(start, 6)
  const fmt = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`
}

/* ── Summary helpers: one window, four granularities ── */
const SUMMARY_MODES = [
  { key: 'days', label: 'Days', count: 7 },
  { key: 'weeks', label: 'Weeks', count: 8 },
  { key: 'months', label: 'Months', count: 12 },
  { key: 'years', label: 'Years', count: 5 },
]

function startOfMonth(date) {
  const x = new Date(date)
  x.setHours(0, 0, 0, 0)
  x.setDate(1)
  return x
}

function addMonths(date, months) {
  const x = new Date(date)
  x.setDate(1)
  x.setMonth(x.getMonth() + months)
  return x
}

function addYears(date, years) {
  const x = new Date(date)
  x.setFullYear(x.getFullYear() + years)
  return x
}

const summaryShortDate = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const summaryMonth = (d) => d.toLocaleDateString(undefined, { month: 'short' })
const summaryDay = (d) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

/* Three series per bucket: donations in, aid assigned, aid released. */
const SUMMARY_SERIES = [
  { key: 'donations', label: 'Donations', color: 'var(--tone-blue)' },
  { key: 'assigned', label: 'Aid assigned', color: 'var(--tone-amber)' },
  { key: 'released', label: 'Aid released', color: 'var(--tone-green)' },
]

/* Fixed dark colors for paper: the theme variables can be too light in dark mode. */
const PRINT_SERIES = [
  { key: 'donations', label: 'Donations', color: '#2563A8' },
  { key: 'assigned', label: 'Aid assigned', color: '#B45309' },
  { key: 'released', label: 'Aid released', color: '#2F855A' },
]

/* SVG bars print reliably (fills print even when background graphics are off). */
function PrintSummaryChart({ rows, series = PRINT_SERIES }) {
  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0)))
  const height = 110
  const width = Math.max(480, rows.length * 52)
  const group = width / Math.max(1, rows.length)
  const barW = Math.min(10, Math.max(3, (group - 14) / series.length))

  return (
    <svg viewBox={`0 0 ${width} ${height + 26}`} className="w-full" role="img" aria-label="Summary chart">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1="0" x2={width} y1={height - f * height} y2={height - f * height} stroke="#d1d5db" strokeWidth="0.5" />
      ))}
      {rows.map((row, i) => {
        const x0 = i * group + group / 2
        return (
          <g key={row.key}>
            {series.map((s, j) => {
              const value = Number(row[s.key]) || 0
              const h = value ? Math.max(2, (value / max) * height) : 0
              const x = x0 - (series.length * barW) / 2 + j * barW
              return (
                <g key={s.key}>
                  <rect x={x} y={height - h} width={Math.max(1, barW - 1)} height={h} fill={s.color} />
                  {value > 0 && (
                    <text x={x + (barW - 1) / 2} y={height - h - 2} textAnchor="middle" fontSize="6" fill="#111827">
                      {value}
                    </text>
                  )}
                </g>
              )
            })}
            <text x={x0} y={height + 10} textAnchor="middle" fontSize="7" fill="#374151">
              {row.short}
            </text>
          </g>
        )
      })}
      <line x1="0" x2={width} y1={height} y2={height} stroke="#6b7280" strokeWidth="0.8" />
    </svg>
  )
}

function SummaryChart({ rows, series = SUMMARY_SERIES, picked, onPick }) {
  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0)))
  return (
    <div className="overflow-x-auto">
      <div className="flex min-w-[540px] items-end gap-1.5" style={{ height: '11rem' }}>
        {rows.map((row) => (
          <button
            type="button"
            key={row.key}
            onClick={() => onPick?.(row.key)}
            className={`flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-lg px-0.5 transition ${
              picked === row.key ? 'bg-admin-light/70' : 'hover:bg-black/[0.03]'
            }`}
            title={row.label}
            aria-pressed={picked === row.key}
          >
            <div className="flex h-full w-full items-end justify-center gap-[2px]">
              {series.map((s) => {
                const value = Number(row[s.key]) || 0
                return (
                  <div key={s.key} className="flex h-full w-full max-w-[16px] flex-col items-center justify-end">
                    <span className="mb-0.5 text-[9px] font-bold leading-none text-ink">{value || ''}</span>
                    <div
                      className="w-full rounded-t-[3px] transition-all"
                      style={{
                        height: `${value ? Math.max(3, (value / max) * 120) : 0}px`,
                        background: s.color,
                        opacity: value ? 1 : 0.25,
                      }}
                    />
                  </div>
                )
              })}
            </div>
            <span className={`w-full truncate text-center text-[9px] font-semibold ${picked === row.key ? 'text-admin-dark' : 'text-faint'}`}>{row.short}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/* One color family per category so every box is easy to tell apart. The values
   are CSS variables so the palette follows the light/dark theme. */
const CATEGORY_COLORS = {
  'Food & Nutrition':              { bg: 'var(--cat-food-bg)', border: 'var(--cat-food-border)', accent: 'var(--cat-food)' },
  'Hygiene & Personal Care':       { bg: 'var(--cat-hygiene-bg)', border: 'var(--cat-hygiene-border)', accent: 'var(--cat-hygiene)' },
  'Medical & Health Supplies':     { bg: 'var(--cat-medical-bg)', border: 'var(--cat-medical-border)', accent: 'var(--cat-medical)' },
  'Clothing & Linens':             { bg: 'var(--cat-clothing-bg)', border: 'var(--cat-clothing-border)', accent: 'var(--cat-clothing)' },
  'Shelter & Survival Gear':       { bg: 'var(--cat-shelter-bg)', border: 'var(--cat-shelter-border)', accent: 'var(--cat-shelter)' },
  'Education & Child Development': { bg: 'var(--cat-education-bg)', border: 'var(--cat-education-border)', accent: 'var(--cat-education)' },
}
const FALLBACK_COLORS = [
  { bg: 'var(--cat-alt-5-bg)', border: 'var(--cat-alt-5-border)', accent: 'var(--cat-alt-5)' },
  { bg: 'var(--cat-neutral-bg)', border: 'var(--cat-neutral-border)', accent: 'var(--cat-neutral)' },
  { bg: 'var(--cat-alt-6-bg)', border: 'var(--cat-alt-6-border)', accent: 'var(--cat-alt-6)' },
]

function colorFor(category) {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category]
  let hash = 0
  for (const ch of String(category || '')) hash = (hash * 31 + ch.charCodeAt(0)) % 997
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]
}

/* Display-only cleanup: "alae" -> "Alae", "fabila, gl, rivera" -> "Fabila, gl, Rivera" */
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

/* Blood/health donations are "sensitive personal information" under the Data
   Privacy Act (RA 10173). "Blood pressure monitors" is equipment, not a blood
   donation, so it is deliberately excluded. */
const SENSITIVE_DONATION = /blood(?!\s*pressure)|dugo|plasma|platelet|packed red|whole blood/i
function isSensitiveDonation(d) {
  return (
    SENSITIVE_DONATION.test(String(d?.item || '')) ||
    SENSITIVE_DONATION.test(String(d?.category || ''))
  )
}

function SensitiveBadge({ className = '' }) {
  return (
    <span
      title="Blood/health data is sensitive personal information under RA 10173"
      className={`inline-flex items-center gap-1 rounded-full bg-warn-bg px-2 py-0.5 text-[10px] font-bold text-warn-text ${className}`}
    >
      🛡 Sensitive
    </span>
  )
}

function StockBadge({ qty }) {
  if (qty <= 0) {
    return (
      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-admin-dark">
        Out of stock
      </span>
    )
  }
  if (qty <= LOW_STOCK_THRESHOLD) {
    return (
      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warn-text">
        Low stock
      </span>
    )
  }
  return (
    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-beneficiary-dark">
      In stock
    </span>
  )
}

/* ── Copyable serial number chip ── */
function SerialChip({ serial }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy(e) {
    e.stopPropagation()
    if (!serial) return
    try {
      await navigator.clipboard.writeText(serial)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard blocked — fall back to manual select
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Copy serial number"
      className="no-print inline-flex items-center gap-1 rounded bg-admin-light px-2 py-1 font-mono text-[11px] font-bold text-admin-dark hover:bg-admin/20"
    >
      {serial || '—'}
      <span className="text-[10px]">{copied ? '✓ Copied' : '⧉'}</span>
    </button>
  )
}

const editInputClass = "w-full rounded-lg border border-line bg-white px-3 py-2 text-xs outline-none focus:border-admin"

function EditDistributionRow({ dist, onCancel, onSaved }) {
  const [form, setForm] = useState({
    category: dist.category || '',
    item: dist.item || '',
    quantity: dist.quantity ?? '',
    unit: dist.unit || 'kg',
    barangay: dist.barangay || '',
    household_head: dist.household_head || '',
    serial_number: dist.serial_number || '',
  })
  const [saving, setSaving] = useState(false)

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function save() {
    setSaving(true)
    const { error } = await supabase
      .from('distributions')
      .update({
        category: form.category,
        item: form.item,
        quantity: Number(form.quantity) || 0,
        unit: form.unit,
        barangay: form.barangay,
        household_head: form.household_head,
        serial_number: form.serial_number,
      })
      .eq('id', dist.id)
    setSaving(false)
    if (!error) onSaved()
  }

  return (
    <div className="rounded-lg border border-admin bg-admin-light px-4 py-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted">Category</label>
          <select
            value={form.category}
            onChange={(e) => update('category', e.target.value)}
            className={editInputClass}
          >
            <option value="" disabled>Select category</option>
            {Object.keys(CATEGORIES).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted">Item</label>
          <input value={form.item} onChange={(e) => update('item', e.target.value)} className={editInputClass} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted">Quantity</label>
          <input type="number" min="0" value={form.quantity} onChange={(e) => update('quantity', e.target.value)} className={editInputClass} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted">Unit</label>
          <select value={form.unit} onChange={(e) => update('unit', e.target.value)} className={editInputClass}>
            {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted">Barangay</label>
          <input value={form.barangay} onChange={(e) => update('barangay', e.target.value)} className={editInputClass} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-muted">Household head</label>
          <input value={form.household_head} onChange={(e) => update('household_head', e.target.value)} className={editInputClass} />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-semibold text-muted">Serial number</label>
          <input value={form.serial_number} onChange={(e) => update('serial_number', e.target.value)} className={editInputClass} />
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-admin px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button onClick={onCancel} className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-faint">
          Cancel
        </button>
      </div>
    </div>
  )
}

/* ── One distribution record, shown inside its beneficiary card ── */
function DistributionRow({
  dist, isOpen, onToggle, isEditing, onEdit, onCancelEdit, onSaved,
  onArchive, archiving,
}) {
  if (isEditing) {
    return <EditDistributionRow dist={dist} onCancel={onCancelEdit} onSaved={onSaved} />
  }

  const c = colorFor(dist.category)

  return (
    <div className="rounded-lg border border-line-soft bg-white">
      <div className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        <button onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: c.accent }} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-ink">{dist.item}</div>
            <div className="text-[11px] text-faint">
              {dist.category || 'Uncategorized'} · {formatDateTime(dist.created_at)}
            </div>
          </div>
        </button>
        <div className="flex items-center gap-3">
          <span
            className={`rounded-md px-2 py-1 text-[10px] font-bold ${
              dist.released_at ? 'bg-donor-light text-donor-dark' : 'bg-warn-bg text-warn-text'
            }`}
          >
            {dist.released_at ? 'Claimed' : 'Unclaimed'}
          </span>
          <span
            className="rounded-md px-2.5 py-1 text-xs font-bold"
            style={{ background: c.bg, color: c.accent }}
          >
            {dist.quantity ?? 0} {dist.unit || ''}
          </span>
          <button onClick={onToggle} className="no-print text-xs text-faint">{isOpen ? '▲' : '▼'}</button>
        </div>
      </div>

      {isOpen && (
        <div className="border-t border-line-soft px-4 py-3 text-xs text-muted">
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
            <div><span className="text-faint">Category:</span> {dist.category || '—'}</div>
            <div><span className="text-faint">Region/Province:</span> {[dist.region, dist.province].filter(Boolean).join(', ') || '—'}</div>
            <div><span className="text-faint">City/Municipality:</span> {dist.city_municipality || '—'}</div>
            <div><span className="text-faint">Evacuation center:</span> {dist.evacuation_center || '—'}</div>
            <div><span className="text-faint">Contact:</span> {dist.contact_primary || '—'}</div>
            <div><span className="text-faint">4Ps beneficiary:</span> {dist.is_4ps_beneficiary ? 'Yes' : 'No'}</div>
            <div>
              <span className="text-faint">Claim status:</span>{' '}
              <span className={dist.released_at ? 'font-bold text-donor-dark' : 'font-bold text-warn-text'}>
                {dist.released_at ? 'Claimed' : 'Unclaimed'}
              </span>
            </div>
            <div><span className="text-faint">Released:</span> {dist.released_at ? formatDateTime(dist.released_at) : '—'}</div>
            <div><span className="text-faint">Assignment status:</span> {dist.status || '—'}</div>
            <div><span className="text-faint">Recorded:</span> {formatDateTime(dist.created_at)}</div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={onEdit}
              className="no-print rounded-lg bg-line-soft px-3 py-1.5 text-[11px] font-semibold text-ink hover:bg-line"
            >
              Edit this record
            </button>
            <button
              onClick={() => onArchive?.(dist)}
              disabled={archiving}
              className="no-print inline-flex items-center gap-1.5 rounded-lg border border-admin/40 bg-white px-3 py-1.5 text-[11px] font-semibold text-admin-dark hover:bg-admin-light disabled:opacity-50"
            >
              <Icon path={icons.archive} className="h-3.5 w-3.5" />
              {archiving ? 'Archiving…' : 'Archive this record'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ── One beneficiary household as a tappable card; opens to list everything they received ── */
function BeneficiarySection({
  group, isOpen, onToggleSection,
  openDistId, setOpenDistId, editingDistId, setEditingDistId, onSaved,
  onArchiveRecord, onArchiveGroup, archiveBusy,
}) {
  const categories = useMemo(() => {
    return [...new Set(group.items.map((d) => d.category || 'Uncategorized'))]
  }, [group.items])

  const claims = useMemo(() => {
    const claimed = group.items.filter((d) => !!d.released_at).length
    return { claimed, unclaimed: group.items.length - claimed }
  }, [group.items])

  return (
    <div className="overflow-hidden rounded-card bg-white shadow-[0_2px_6px_rgba(0,0,0,0.08)]">
      <div
        role="button"
        tabIndex={0}
        onClick={onToggleSection}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onToggleSection() }}
        className="flex w-full cursor-pointer items-start justify-between gap-3 p-4 text-left transition hover:bg-line-soft/40"
      >
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-ink">
            {tidy(group.household_head) || 'Unnamed household'}
          </div>
          <div className="mt-0.5 text-[11px] text-faint">
            Brgy. {tidy(group.barangay) || '—'} ·{' '}
            {group.items.length > 0
              ? `Last: ${formatDateTime(group.latest)}`
              : `Registered: ${formatDateTime(group.latest)}`}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {group.items.length > 0 ? (
              <>
                <SerialChip serial={group.serial} />
                <span className="rounded bg-donor-light px-2 py-1 text-[10px] font-bold text-donor-dark">
                  {claims.claimed} claimed
                </span>
                {claims.unclaimed > 0 && (
                  <span className="rounded bg-warn-bg px-2 py-1 text-[10px] font-bold text-warn-text">
                    {claims.unclaimed} unclaimed
                  </span>
                )}
              </>
            ) : (
              <span className="rounded bg-warn-bg px-2 py-1 text-[10px] font-bold text-warn-text">
                No aid yet
              </span>
            )}
            {group.profile_incomplete && (
              <span className="rounded bg-donor-light px-2 py-1 text-[10px] font-bold text-donor-dark">
                Pending profile
              </span>
            )}
            {group.status === 'deceased' && (
              <span className="rounded bg-admin px-2 py-1 text-[10px] font-bold text-white">
                Deceased
              </span>
            )}
            <span className="flex items-center gap-1">
              {categories.map((cat) => (
                <span
                  key={cat}
                  title={cat}
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: colorFor(cat).accent }}
                />
              ))}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center">
          {group.items.length > 0 ? (
            <span className="rounded-lg bg-admin-light px-3 py-1.5 text-center text-admin-dark">
              <span className="block text-xl font-bold leading-none">{group.items.length}</span>
              <span className="text-[10px] font-semibold">item{group.items.length === 1 ? '' : 's'}</span>
            </span>
          ) : (
            <span className="rounded-lg bg-line-soft px-3 py-1.5 text-center text-muted">
              <span className="block text-[10px] font-bold leading-tight">Not yet</span>
              <span className="text-[10px] font-semibold">given aid</span>
            </span>
          )}
          <span className="no-print mt-1 text-xs text-faint">{isOpen ? '▲' : '▼'}</span>
        </div>
      </div>

      {isOpen && (
        <div className="space-y-2 border-t border-line-soft bg-line-soft/30 p-4">
          {group.items.length === 0 ? (
            <div className="rounded-lg border border-line bg-white px-3 py-2.5 text-xs text-muted">
              {group.profile_incomplete ? (
                <>
                  Beneficiary account created, but the household profile is not complete yet. It is included here as a
                  pending beneficiary; ask them to finish their profile or complete it from the registry.
                </>
              ) : (
                <>
                  Registered household with no aid assigned yet. Give aid in{' '}
                  <span className="font-bold text-admin-dark">Individual aid</span>{' '}
                  or plan it in <span className="font-bold text-admin-dark">Batch distribution</span>.
                </>
              )}
              {group.email && <span className="mt-1 block text-[11px] text-faint">{group.email}</span>}
              {(group.previous_barangay || group.deceased_at || group.status_note) && (
                <span className="mt-1 block text-[11px] text-faint">
                  {group.previous_barangay && (
                    <>
                      Moved from Brgy. {group.previous_barangay} → Brgy. {group.barangay || '—'}
                      {group.barangay_changed_at
                        ? ` · ${new Date(group.barangay_changed_at).toLocaleDateString()}`
                        : ''}
                    </>
                  )}
                  {group.deceased_at && (
                    <>
                      {group.previous_barangay ? ' · ' : ''}
                      Marked deceased {new Date(group.deceased_at).toLocaleDateString()}
                    </>
                  )}
                  {group.status_note && (
                    <>
                      {(group.previous_barangay || group.deceased_at) ? ' · ' : ''}
                      {group.status_note}
                    </>
                  )}
                </span>
              )}
              {group.household_size > 0 && (
                <span className="mt-1 block text-[11px] text-faint">
                  Household size: {group.household_size}
                  {group.verification_status && group.verification_status !== 'verified'
                    ? ` · ${group.verification_status === 'pending' ? 'For verification' : group.verification_status}`
                    : ''}
                </span>
              )}
            </div>
          ) : (
            <>
              <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
                  {group.items.length} distribution record{group.items.length === 1 ? '' : 's'}
                </span>
                <button
                  onClick={() => onArchiveGroup?.(group)}
                  disabled={archiveBusy === `group-${group.key}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-admin/40 bg-white px-3 py-1.5 text-[11px] font-bold text-admin-dark hover:bg-admin-light disabled:opacity-50"
                >
                  <Icon path={icons.archive} className="h-3.5 w-3.5" />
                  {archiveBusy === `group-${group.key}` ? 'Archiving…' : 'Archive all records'}
                </button>
              </div>
              {group.items.map((d) => (
                <DistributionRow
                  key={d.id}
                  dist={d}
                  isOpen={openDistId === d.id}
                  onToggle={() => setOpenDistId((cur) => (cur === d.id ? null : d.id))}
                  isEditing={editingDistId === d.id}
                  onEdit={() => setEditingDistId(d.id)}
                  onCancelEdit={() => setEditingDistId(null)}
                  onSaved={onSaved}
                  onArchive={onArchiveRecord}
                  archiving={archiveBusy === `record-${d.id}`}
                />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* ── One barangay as a tappable box: donations from it + aid given to it ── */
function BarangayBox({ row, isOpen, onToggle }) {
  return (
    <div
      className={`overflow-hidden rounded-card border-t-4 bg-white shadow-[0_2px_6px_rgba(0,0,0,0.08)] ${
        isOpen ? 'col-span-2 sm:col-span-3 lg:col-span-4' : ''
      }`}
      style={{ borderTopColor: row.official ? 'var(--tone-green)' : 'var(--tone-amber)' }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onToggle() }}
        className="cursor-pointer p-3 transition hover:bg-line-soft/40"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="text-sm font-bold leading-tight text-ink">{row.label}</div>
          <span className="no-print text-xs text-faint">{isOpen ? '▲' : '▼'}</span>
        </div>
        {!row.official && row.key !== 'unspecified' && (
          <div className="mt-0.5 text-[10px] font-semibold text-warn-text">⚠ Not in official list</div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-donor-light p-2 text-center">
            <div className="text-xl font-bold leading-none text-donor-dark">{row.donations}</div>
            <div className="mt-1 text-[10px] font-semibold text-muted">donations</div>
          </div>
          <div className="rounded-lg bg-beneficiary-light p-2 text-center">
            <div className="text-xl font-bold leading-none text-beneficiary-dark">{row.distributions}</div>
            <div className="mt-1 text-[10px] font-semibold text-muted">given aid</div>
          </div>
        </div>
      </div>

      {isOpen && (
        <div className="grid gap-4 border-t border-line-soft bg-line-soft/30 p-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-donor-dark">
              Donated from here · {row.confirmed} of {row.donations} confirmed
            </div>
            {row.donatedItems.length === 0 ? (
              <p className="text-[11px] text-faint">No donations.</p>
            ) : (
              <div className="space-y-1.5">
                {row.donatedItems.map((it) => (
                  <div key={`${it.item}|${it.unit}`} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs">
                    <span className="font-semibold text-ink">{it.item}{it.count > 1 ? ` ×${it.count}` : ''}</span>
                    <span className="font-bold text-donor-dark">{it.total} {it.unit}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-beneficiary-dark">
              Given to here · {row.households} household{row.households === 1 ? '' : 's'}
            </div>
            {row.givenItems.length === 0 ? (
              <p className="text-[11px] text-faint">No aid given yet.</p>
            ) : (
              <div className="space-y-1.5">
                {row.givenItems.map((it) => (
                  <div key={`${it.item}|${it.unit}`} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs">
                    <span className="font-semibold text-ink">{it.item}{it.count > 1 ? ` ×${it.count}` : ''}</span>
                    <span className="font-bold text-beneficiary-dark">{it.total} {it.unit}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── One donor as a tappable card: donations grouped by item ── */
function DonorCard({ donor, donations, noAccount = false }) {
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const name =
    donor.full_name ||
    donations.find((d) => d.donor_name)?.donor_name ||
    (donor.email ? donor.email.split('@')[0] : 'Unnamed donor')

  const grouped = useMemo(() => {
    const map = {}
    donations.forEach((d) => {
      const k = `${String(d.item || '').trim().toLowerCase()}|${d.unit || ''}`
      if (!map[k]) map[k] = { item: d.item || '—', unit: d.unit || '', category: d.category, count: 0, total: 0, last: d.created_at }
      map[k].count += 1
      map[k].total += Number(d.quantity) || 0
      if (new Date(d.created_at) > new Date(map[k].last)) map[k].last = d.created_at
    })
    return Object.values(map).sort((a, b) => b.count - a.count || b.total - a.total)
  }, [donations])

  const latest = donations[0]?.created_at
  const sensitiveCount = useMemo(() => donations.filter(isSensitiveDonation).length, [donations])

  return (
    <div className="overflow-hidden rounded-card border border-line-soft bg-white">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setOpen((o) => !o) }}
        className="flex cursor-pointer items-center justify-between gap-3 p-4 transition hover:bg-line-soft/40"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="truncate text-sm font-bold text-ink">{name}</div>
              {noAccount && (
                <span className="shrink-0 rounded-full bg-line-soft px-2 py-0.5 text-[10px] font-bold text-muted">
                  No account
                </span>
              )}
            </div>
            {!noAccount && donor.email && (
              <div className="truncate text-[11px] text-faint">{donor.email}</div>
            )}
            {latest && <div className="text-[11px] text-faint">Last donated: {formatDateTime(latest)}</div>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-lg bg-donor-light px-3 py-1.5 text-center text-donor-dark">
            <span className="block text-xl font-bold leading-none">{donations.length}</span>
            <span className="text-[10px] font-semibold">donation{donations.length === 1 ? '' : 's'}</span>
          </span>
          {sensitiveCount > 0 && <SensitiveBadge />}
        </div>
      </div>

      {open && (
        <div className="border-t border-line-soft bg-line-soft/30 p-4">
          {sensitiveCount > 0 && (
            <div className="mb-3 rounded-lg bg-warn-bg px-3 py-2 text-[11px] leading-relaxed text-warn-text">
              🛡 {sensitiveCount} blood/health donation{sensitiveCount === 1 ? '' : 's'} here {sensitiveCount === 1 ? 'is' : 'are'}{' '}
              <b>sensitive personal information</b> under the Data Privacy Act (RA 10173). View
              {sensitiveCount === 1 ? ' it' : ' them'} only with the donor's consent and share
              {sensitiveCount === 1 ? ' it' : ' them'} only with authorized staff.
            </div>
          )}
          {donations.length > 0 && (
            <>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">What they donated</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {grouped.map((g) => {
                  const c = colorFor(g.category)
                  return (
                    <div key={`${g.item}|${g.unit}`} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2">
                      <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: c.accent }} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink">{g.item}</span>
                          {isSensitiveDonation(g) && <SensitiveBadge />}
                        </div>
                        <div className="text-[11px] text-faint">
                          {g.count} time{g.count === 1 ? '' : 's'} · last {formatDateTime(g.last)}
                        </div>
                      </div>
                      <span className="rounded-md px-2.5 py-1 text-xs font-bold" style={{ background: c.bg, color: c.accent }}>
                        {g.total} {g.unit}
                      </span>
                    </div>
                  )
                })}
              </div>

              {donations.length > grouped.length && (
                <div className="mt-2">
                  <button
                    onClick={() => setShowAll((v) => !v)}
                    className="text-[11px] font-semibold text-admin-dark hover:underline"
                  >
                    {showAll ? 'Hide' : 'Show'} all {donations.length} entries
                  </button>
                  {showAll && (
                    <div className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-lg bg-white p-3">
                      {donations.map((d) => (
                        <div key={d.id} className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span>
                            • {d.item} {d.quantity ? `(${d.quantity} ${d.unit || ''})` : ''} — Brgy. {tidy(d.barangay)} —{' '}
                            <span className="text-faint">{formatDateTime(d.created_at)}</span>
                          </span>
                          {isSensitiveDonation(d) && <SensitiveBadge />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

        </div>
      )}
    </div>
  )
}

export default function ReportsTab() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [search, setSearch] = useState('')
  const [donations, setDonations] = useState([])
  const [distributions, setDistributions] = useState([])
  const [inventory, setInventory] = useState([])
  const [donors, setDonors] = useState([])
  const [beneficiaries, setBeneficiaries] = useState([])
  const [loading, setLoading] = useState(true)
  const [archiveBusy, setArchiveBusy] = useState(null) // `record-<id>` | `group-<key>`
  const [archiveNotice, setArchiveNotice] = useState('')
  const [archiveError, setArchiveError] = useState('')
  const [openDistId, setOpenDistId] = useState(null)
  const [editingDistId, setEditingDistId] = useState(null)
  const [openBeneficiaries, setOpenBeneficiaries] = useState({})
  const [openBeneficiaryBarangays, setOpenBeneficiaryBarangays] = useState(() => new Set())
  const [itemFilter, setItemFilter] = useState('') // tapped stock item -> show who received it
  const [stockView, setStockView] = useState('all') // 'all' | 'attention'
  const [openBarangays, setOpenBarangays] = useState({})
  const [activeTab, setActiveTab] = useState('charts') // 'charts' | 'weekly' | 'stock' | 'beneficiaries' | 'barangays' | 'donors' | 'registry'
  const [showDays, setShowDays] = useState(false) // collapsible "days with activity" shortcuts
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const [summaryMode, setSummaryMode] = useState('days') // 'days' | 'weeks' | 'months' | 'years'
  const [summaryPick, setSummaryPick] = useState(null) // bucket key tapped in the chart
  const [showAllHouseholds, setShowAllHouseholds] = useState(false)
  const tabsRef = useRef(null)

  /* Previous / Next moves the summary anchor by one period. */
  function shiftSummary(direction) {
    setWeekStart((w) => {
      if (summaryMode === 'months') return addMonths(w, direction)
      if (summaryMode === 'years') return addYears(w, direction)
      return addDays(w, direction * 7)
    })
  }

  // Open a tab and, if the user came from a shortcut while scrolled deep in a
  // long section, bring the tab content back to the top so it does not appear
  // halfway down the page.
  function openTab(key, { resetItemFilter = false } = {}) {
    setActiveTab(key)
    if (resetItemFilter) setItemFilter('')
    requestAnimationFrame(() => {
      const node = tabsRef.current
      if (node && node.getBoundingClientRect().top < 0) {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    })
  }

  function showRecipientsOf(itemName) {
    setItemFilter(itemName)
    setOpenBeneficiaries({})
    openTab('beneficiaries')
  }

  async function loadAll() {
    setLoading(true)
    const [donationsRes, distributionsRes, inventoryRes, donorsRes, beneficiariesRes, beneficiaryProfilesRes] = await Promise.all([
      supabase.from('donations').select('*').order('created_at', { ascending: false }),
      supabase.from('distributions').select('*').order('created_at', { ascending: false }),
      supabase.from('inventory').select('*').order('category', { ascending: true }).order('item', { ascending: true }),
      supabase.from('profiles').select('*').eq('role', 'donor'),
      supabase
        .from('beneficiaries')
        .select('id, household_head, barangay, contact_number, household_size, verification_status, status, previous_barangay, barangay_changed_at, deceased_at, status_note, created_at')
        .order('household_head'),
      // Only accounts that still have an auth user. Orphan profile rows cannot
      // log in or own a household, so they must not show as pending.
      supabase.rpc('beneficiary_accounts'),
    ])
    setDonations(donationsRes.data || [])
    // Archived distribution records belong in the Archive tab, not in the live report.
    setDistributions((distributionsRes.data || []).filter((d) => !d.archived_at))
    setInventory(inventoryRes.data || [])
    setDonors(donorsRes.data || [])

    let allHouseholdRows = beneficiariesRes.data || []
    if (beneficiariesRes.error && /previous_barangay|barangay_changed_at|deceased_at|status_note/i.test(beneficiariesRes.error.message || '')) {
      // Older databases that have not run the transfer/deceased migration yet
      // still get the full report, just without the extra status notes.
      const fallback = await supabase
        .from('beneficiaries')
        .select('id, household_head, barangay, contact_number, household_size, verification_status, status, created_at')
        .order('household_head')
      allHouseholdRows = fallback.data || []
    }
    // Archived households stay out of the live report, but their account still
    // exists. Use every household id here so an archived account is not
    // mistaken for a brand-new registration without a household profile.
    const householdIds = new Set(allHouseholdRows.map((b) => b.id))
    const householdRows = allHouseholdRows.filter((b) => b.status !== 'archived')
    const pendingProfiles = (beneficiaryProfilesRes.data || [])
      .filter((p) => !householdIds.has(p.id))
      .map((p) => ({
        id: p.id,
        household_head: p.full_name || p.email || 'Pending registration',
        email: p.email,
        username: p.username || null,
        barangay: '',
        contact_number: '',
        household_size: 0,
        verification_status: 'pending-profile',
        profile_incomplete: true,
        created_at: p.created_at,
      }))

    setBeneficiaries([...householdRows, ...pendingProfiles])
    setLoading(false)
  }

  useEffect(() => {
    loadAll()
  }, [])

  function flashArchive(msg) {
    setArchiveNotice(msg)
    setTimeout(() => setArchiveNotice(''), 3200)
  }

  async function archiveRecords(records, busyKey, successMessage) {
    if (!records?.length) return
    setArchiveBusy(busyKey)
    setArchiveError('')
    const ids = records.map((r) => r.id)
    const { data, error } = await supabase
      .from('distributions')
      .update({ archived_at: new Date().toISOString() })
      .in('id', ids)
      .select('id')
    setArchiveBusy(null)

    if (error || !data || data.length === 0) {
      if (error && (error.code === '42703' || /archived_at/i.test(error.message || ''))) {
        setArchiveError(
          'Archiving distributions is not set up in the database yet. Run this once in the Supabase SQL Editor: ' +
            'alter table public.distributions add column if not exists archived_at timestamptz;'
        )
      } else {
        setArchiveError(
          error
            ? `Could not archive: ${error.message}`
            : 'Could not archive. Check that your account still has admin access.'
        )
      }
      return
    }

    setDistributions((cur) => cur.filter((d) => !ids.includes(d.id)))
    setEditingDistId(null)
    setOpenDistId(null)
    flashArchive(successMessage)
  }

  function archiveRecord(dist) {
    const label = [dist.item, dist.household_head].filter(Boolean).join(' · ')
    if (
      !window.confirm(
        `Archive this record?\n\n${label}\n\nIt will move to the Archive tab and can be restored there. Inventory is not changed.`
      )
    ) {
      return
    }
    archiveRecords(
      [dist],
      `record-${dist.id}`,
      `Archived "${dist.item || 'distribution record'}". You can restore it from the Archive tab.`
    )
  }

  function archiveGroup(group) {
    const count = group.items.length
    if (
      !window.confirm(
        `Archive all ${count} distribution record${count === 1 ? '' : 's'} for ${
          group.household_head || 'this household'
        }?\n\nThey will move to the Archive tab and can be restored there. Inventory is not changed.`
      )
    ) {
      return
    }
    archiveRecords(
      group.items,
      `group-${group.key}`,
      `Archived ${count} record${count === 1 ? '' : 's'} for ${group.household_head || 'this household'}.`
    )
  }

  const filteredDonations = useMemo(() => {
    return donations.filter((d) => {
      if (d.status === 'archived') return false
      const given = (d.donation_date || d.created_at)?.slice(0, 10)
      if (dateFrom && given < dateFrom) return false
      if (dateTo && given > dateTo) return false
      return true
    })
  }, [donations, dateFrom, dateTo])

  const dateFilteredDistributions = useMemo(() => {
    return distributions.filter((d) => {
      // Staff assign aid as confirmed in the Beneficiary registry. Released aid
      // stays confirmed too, with released_at recording the actual hand-over.
      if ((d.status || 'confirmed') !== 'confirmed') return false
      // Filter by the date the aid was given, falling back to when the row was made.
      const given = (d.released_at || d.created_at)?.slice(0, 10)
      if (dateFrom && given < dateFrom) return false
      if (dateTo && given > dateTo) return false
      return true
    })
  }, [distributions, dateFrom, dateTo])

  const filteredDistributions = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return dateFilteredDistributions
    return dateFilteredDistributions.filter((d) => {
      return [
        d.serial_number, d.household_head, d.barangay,
        d.item, d.category, d.city_municipality, d.evacuation_center,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [dateFilteredDistributions, search])

  /* One card per real household. Registered beneficiaries appear even when no
     aid has been assigned yet; older walk-in records without a registry row are
     still grouped by name so nothing disappears from the report. */
  function normName(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  }

  const beneficiaryDistributions = useMemo(() => {
    if (!itemFilter) return filteredDistributions
    const key = itemFilter.trim().toLowerCase()
    return filteredDistributions.filter((d) => String(d.item || '').trim().toLowerCase() === key)
  }, [filteredDistributions, itemFilter])

  const beneficiaryGroups = useMemo(() => {
    const map = {}
    const names = {}

    // 1. Every registered household gets a card, aided or not.
    beneficiaries.forEach((b) => {
      const key = `registered:${b.id}`
      map[key] = {
        key,
        household_head: b.household_head,
        barangay: b.barangay,
        email: b.email,
        username: b.username,
        latest: b.created_at,
        earliest: b.created_at,
        serial: '',
        items: [],
        registered: true,
        household_size: b.household_size,
        verification_status: b.verification_status,
        profile_incomplete: b.profile_incomplete,
        status: b.status,
        previous_barangay: b.previous_barangay,
        barangay_changed_at: b.barangay_changed_at,
        deceased_at: b.deceased_at,
        status_note: b.status_note,
      }
      const nameKey = normName(b.household_head)
      if (nameKey) {
        if (!names[nameKey]) names[nameKey] = []
        names[nameKey].push(key)
      }
    })

    // 2. Attach aid records to their registered household (id first, name next).
    beneficiaryDistributions.forEach((d) => {
      const nameKey = normName(d.household_head)
      const key =
        (d.household_id && map[`registered:${d.household_id}`]
          ? `registered:${d.household_id}`
          : names[nameKey]?.[0]) || `walkin:${nameKey || `no-name-${d.id}`}`

      const rowDate = d.released_at || d.created_at

      if (!map[key]) {
        map[key] = {
          key,
          household_head: d.household_head,
          barangay: d.barangay,
          latest: rowDate,
          earliest: d.created_at,
          serial: d.serial_number || '',
          items: [],
          registered: false,
        }
      }
      const hadItems = map[key].items.length > 0
      map[key].items.push(d)
      // Show the date the aid was given (released_at) when it exists. The first
      // item always wins over the household's registration date.
      if (!hadItems || new Date(rowDate || 0) > new Date(map[key].latest || 0)) {
        map[key].latest = rowDate
        if (!map[key].registered) {
          map[key].household_head = d.household_head
          map[key].barangay = d.barangay
        }
      }
      // Keep the serial from this person's very first visit as their canonical number.
      if (new Date(d.created_at || 0) < new Date(map[key].earliest || 0)) {
        map[key].earliest = d.created_at
        if (d.serial_number) map[key].serial = d.serial_number
      }
    })

    const q = search.trim().toLowerCase()
    const dateFilterActive = !!(dateFrom || dateTo)
    return Object.values(map)
      .filter((g) => {
        // With a date range, only show households that have records inside it;
        // otherwise a December registration still shows up under February.
        if (dateFilterActive && g.items.length === 0) return false
        // A tapped stock item only shows households that received that item.
        if (itemFilter && g.items.length === 0) return false
        // Aid records were already filtered by the search box. Apply it here
        // only to registered households that have no records of their own.
        if (!q || g.items.length > 0) return true
        return [g.household_head, g.barangay, g.serial, g.email, g.username]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      })
      .sort(
        (a, b) =>
          Number(a.items.length === 0) - Number(b.items.length === 0) ||
          new Date(b.latest || 0) - new Date(a.latest || 0)
      )
  }, [beneficiaries, beneficiaryDistributions, itemFilter, search, dateFrom, dateTo])

  /* Same barangay sections as the donor registry, so both reports read alike.
     Only the 22 official barangays are shown: names are normalised ("Sto. Niño"
     = "Santo Niño") and records with no/unknown barangay are left out. */
  const officialBarangayByKey = useMemo(
    () => new Map(BARANGAY_POSITIONS.map((b) => [normalizeBarangayName(b.name), b.name])),
    []
  )

  const beneficiaryByBarangay = useMemo(() => {
    const map = new Map()
    beneficiaryGroups.forEach((g) => {
      const key = normalizeBarangayName(g.barangay)
      const label = officialBarangayByKey.get(key)
      if (!label) return
      if (!map.has(key)) map.set(key, { key, label, rows: [] })
      map.get(key).rows.push(g)
    })
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label))
  }, [beneficiaryGroups, officialBarangayByKey])

  const beneficiarySearchActive = search.trim().length > 0 || !!itemFilter

  // Pending accounts (auth user but no household row yet) are listed separately
  // and must not inflate the registered-beneficiary count.
  const beneficiariesRegisteredCount = beneficiaries.filter((b) => !b.profile_incomplete).length

  /* Total quantity given out per (category, item, unit) within the filtered range */
  const givenOutByKey = useMemo(() => {
    const map = {}
    filteredDistributions.forEach((d) => {
      const key = `${d.category || ''}|${d.item || ''}|${d.unit || ''}`
      map[key] = (map[key] || 0) + (Number(d.quantity) || 0)
    })
    return map
  }, [filteredDistributions])

  /* Current stock (live, from inventory table) alongside how much was given out
     in the selected date range — "bilin" vs "nabawas". */
  const stockStatus = useMemo(() => {
    return inventory
      .map((inv) => {
        const key = `${inv.category || ''}|${inv.item || ''}|${inv.unit || ''}`
        return {
          id: inv.id,
          category: inv.category || 'Uncategorized',
          item: inv.item,
          unit: inv.unit,
          remaining: inv.quantity_on_hand,
          given_out: givenOutByKey[key] || 0,
        }
      })
      .filter((row) => {
        if (!search.trim()) return true
        const q = search.trim().toLowerCase()
        return [row.item, row.category].some((v) => String(v).toLowerCase().includes(q))
      })
      .sort((a, b) => a.category.localeCompare(b.category) || a.item.localeCompare(b.item))
  }, [inventory, givenOutByKey, search])

  const needsAttentionCount = useMemo(
    () => stockStatus.filter((r) => Number(r.remaining) <= LOW_STOCK_THRESHOLD).length,
    [stockStatus]
  )

  const stockGroups = useMemo(() => {
    const rows =
      stockView === 'attention'
        ? stockStatus.filter((r) => Number(r.remaining) <= LOW_STOCK_THRESHOLD)
        : stockStatus
    const map = {}
    rows.forEach((r) => {
      if (!map[r.category]) map[r.category] = []
      map[r.category].push(r)
    })
    return Object.entries(map)
  }, [stockStatus, stockView])

  const totalItemsGivenOut = useMemo(() => {
    return filteredDistributions.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0)
  }, [filteredDistributions])

  const claimCounts = useMemo(() => {
    const claimedRows = filteredDistributions.filter((d) => !!d.released_at)
    const claimed = claimedRows.length
    const unclaimed = filteredDistributions.length - claimed
    const sumQty = (rows) => rows.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0)
    return {
      claimed,
      unclaimed,
      claimedItems: sumQty(claimedRows),
      unclaimedItems: sumQty(filteredDistributions) - sumQty(claimedRows),
    }
  }, [filteredDistributions])

  /* Dates that actually have distribution activity, with counts — used as
     quick-jump suggestions so staff don't have to guess which day to open. */
  const activeDates = useMemo(() => {
    const map = {}
    dateFilteredDistributions.forEach((d) => {
      const day = d.created_at?.slice(0, 10)
      if (!day) return
      map[day] = (map[day] || 0) + 1
    })
    return Object.entries(map)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 8)
  }, [dateFilteredDistributions])

  function formatDayLabel(isoDay) {
    const d = new Date(`${isoDay}T00:00:00`)
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
  }

  function applyQuickRange(kind) {
    const now = new Date()
    const toISODate = (d) => d.toISOString().slice(0, 10)

    if (kind === 'today') {
      const t = toISODate(now)
      setDateFrom(t)
      setDateTo(t)
    } else if (kind === 'yesterday') {
      const y = new Date(now)
      y.setDate(y.getDate() - 1)
      const t = toISODate(y)
      setDateFrom(t)
      setDateTo(t)
    } else if (kind === 'week') {
      const start = new Date(now)
      start.setDate(start.getDate() - 6)
      setDateFrom(toISODate(start))
      setDateTo(toISODate(now))
    } else if (kind === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      setDateFrom(toISODate(start))
      setDateTo(toISODate(now))
    } else if (kind === 'all') {
      setDateFrom('')
      setDateTo('')
    }
  }

  /* Distribution rows saved before the household had a barangay fall back to
     the household's current barangay instead of showing as "Unspecified". */
  const householdBarangay = useMemo(
    () => createHouseholdBarangayLookup(beneficiaries),
    [beneficiaries]
  )

  const byBarangay = useMemo(() => {
    const map = {}
    filteredDonations.forEach((d) => {
      const b = d.barangay || 'Unspecified'
      map[b] = map[b] || { barangay: b, donations: 0, confirmed: 0 }
      map[b].donations += 1
      if (d.status === 'confirmed') map[b].confirmed += 1
    })
    return Object.values(map).sort((a, b) => b.donations - a.donations)
  }, [filteredDonations])

  const distributionsByBarangay = useMemo(() => {
    const map = {}
    filteredDistributions.forEach((d) => {
      const b = resolveDistributionBarangay(d, householdBarangay) || 'Unspecified'
      map[b] = map[b] || { barangay: b, distributions: 0 }
      map[b].distributions += 1
    })
    return Object.values(map).sort((a, b) => b.distributions - a.distributions)
  }, [filteredDistributions, householdBarangay])

  /* One row per barangay: donations FROM it + aid given TO it (date range applies) */
  const barangaySummary = useMemo(() => {
    const officialByKey = {}
    /* Same normaliser as the map, so "Brgy. Alae", "Sto. Niño", accents and
       hyphens all count as the official barangay instead of a separate row. */
    BARANGAY_POSITIONS.forEach((b) => { officialByKey[normalizeBarangayName(b.name)] = b.name })

    const map = {}
    function ensure(raw) {
      const key = normalizeBarangayName(raw) || 'unspecified'
      if (!map[key]) {
        const official = officialByKey[key]
        map[key] = {
          key,
          official: !!official,
          label: official || (key === 'unspecified' ? 'No barangay recorded' : tidy(String(raw).trim())),
          donations: 0, confirmed: 0, distributions: 0,
          households: new Set(), donated: {}, given: {},
        }
      }
      return map[key]
    }
    function addItem(bucket, d) {
      const k = `${String(d.item || '').trim().toLowerCase()}|${d.unit || ''}`
      if (!bucket[k]) bucket[k] = { item: d.item || '—', unit: d.unit || '', count: 0, total: 0 }
      bucket[k].count += 1
      bucket[k].total += Number(d.quantity) || 0
    }

    filteredDonations.forEach((d) => {
      const r = ensure(d.barangay)
      r.donations += 1
      if (d.status === 'confirmed') r.confirmed += 1
      addItem(r.donated, d)
    })
    filteredDistributions.forEach((d) => {
      const r = ensure(resolveDistributionBarangay(d, householdBarangay))
      r.distributions += 1
      const id = d.serial_number || d.household_head
      if (id) r.households.add(id)
      addItem(r.given, d)
    })

    return Object.values(map)
      .map((r) => ({
        ...r,
        households: r.households.size,
        donatedItems: Object.values(r.donated).sort((a, b) => b.total - a.total),
        givenItems: Object.values(r.given).sort((a, b) => b.total - a.total),
      }))
      .sort((a, b) => b.donations + b.distributions - (a.donations + a.distributions))
  }, [filteredDonations, filteredDistributions, householdBarangay])

  const unofficialBarangays = barangaySummary.filter((r) => !r.official && r.key !== 'unspecified')

  const uniqueHouseholds = useMemo(() => {
    return new Set(
      filteredDistributions
        .map((d) => d.serial_number || d.household_head)
        .filter(Boolean)
    ).size
  }, [filteredDistributions])

  const donorSummaries = useMemo(() => {
    const registered = donors.filter((donor) => !donor.archived_at)
    const knownDonorIds = new Set(donors.map((donor) => donor.id))

    const withAccount = registered
      .map((donor) => ({
        donor,
        noAccount: false,
        donations: donations.filter((d) => d.donor_id === donor.id && d.status !== 'archived'),
      }))
      .filter((s) => s.donations.length > 0)

    /* Walk-in donors (no login): group their donations by the name staff typed,
       so an organization such as DSWDO still appears in the report. */
    const withoutAccount = new Map()
    donations.forEach((d) => {
      if (d.status === 'archived') return
      if (d.donor_id && knownDonorIds.has(d.donor_id)) return

      const name = String(d.donor_name || '').trim() || 'Anonymous donor'
      const key = name.toLowerCase().replace(/\s+/g, ' ')
      if (!withoutAccount.has(key)) {
        withoutAccount.set(key, {
          donor: { id: `no-account-${key}`, full_name: name, email: '' },
          noAccount: true,
          donations: [],
        })
      }
      withoutAccount.get(key).donations.push(d)
    })

    return [...withAccount, ...withoutAccount.values()].sort(
      (a, b) => new Date(b.donations[0]?.created_at || 0) - new Date(a.donations[0]?.created_at || 0)
    )
  }, [donors, donations])

  /* Donor profiles have no barangay column, so take the most common barangay
     from that donor's donation records for the registry grouping. */
  const donorBarangayById = useMemo(() => {
    const counts = {}
    donations.forEach((d) => {
      if (!d.donor_id || !d.barangay) return
      const key = String(d.barangay).trim()
      if (!key) return
      if (!counts[d.donor_id]) counts[d.donor_id] = {}
      counts[d.donor_id][key] = (counts[d.donor_id][key] || 0) + 1
    })
    return Object.fromEntries(
      Object.entries(counts).map(([id, byName]) => [
        id,
        Object.entries(byName).sort((a, b) => b[1] - a[1])[0][0],
      ])
    )
  }, [donations])

  /* ── Summary tab: days, weeks, months or years around the anchor date ──
     Independent of the date filter above. The window always ends at the
     period that contains `weekStart`, so Previous / Next only moves the anchor. */
  const weekly = useMemo(() => {
    const mode = SUMMARY_MODES.find((m) => m.key === summaryMode) || SUMMARY_MODES[0]
    const buckets = []
    let start
    let end

    if (mode.key === 'days') {
      start = startOfWeek(weekStart)
      end = addDays(start, 7)
      for (let i = 0; i < 7; i++) {
        const s = addDays(start, i)
        buckets.push({
          key: dayKey(s), start: s, end: addDays(s, 1),
          short: s.toLocaleDateString(undefined, { weekday: 'short' }),
          label: summaryDay(s),
        })
      }
    } else if (mode.key === 'weeks') {
      const lastWeek = startOfWeek(weekStart)
      start = addDays(lastWeek, -7 * (mode.count - 1))
      end = addDays(lastWeek, 7)
      for (let i = 0; i < mode.count; i++) {
        const s = addDays(start, i * 7)
        const e = addDays(s, 7)
        buckets.push({
          key: dayKey(s), start: s, end: e,
          short: summaryShortDate(s),
          label: `${summaryShortDate(s)} – ${summaryShortDate(addDays(e, -1))}`,
        })
      }
    } else if (mode.key === 'months') {
      end = addMonths(startOfMonth(weekStart), 1)
      start = addMonths(end, -mode.count)
      for (let i = 0; i < mode.count; i++) {
        const s = addMonths(start, i)
        const e = addMonths(s, 1)
        buckets.push({
          key: `${s.getFullYear()}-${s.getMonth()}`, start: s, end: e,
          short: summaryMonth(s),
          label: s.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        })
      }
    } else {
      end = new Date(weekStart.getFullYear() + 1, 0, 1)
      start = new Date(end.getFullYear() - mode.count, 0, 1)
      for (let i = 0; i < mode.count; i++) {
        const y = start.getFullYear() + i
        buckets.push({
          key: String(y), start: new Date(y, 0, 1), end: new Date(y + 1, 0, 1),
          short: String(y), label: String(y),
        })
      }
    }

    const inWindow = (iso) => {
      if (!iso) return false
      const t = new Date(iso)
      return t >= start && t < end
    }
    const inBucket = (bucket, iso) => {
      if (!iso) return false
      const t = new Date(iso)
      return t >= bucket.start && t < bucket.end
    }

    const rangeDonations = donations.filter((d) => d.status !== 'archived' && inWindow(d.created_at))
    const rangeAssigned = distributions.filter((d) => inWindow(d.created_at))
    const rangeReleased = distributions.filter((d) => inWindow(d.released_at))

    const rows = buckets.map((bucket) => {
      const dRows = rangeDonations.filter((d) => inBucket(bucket, d.created_at))
      return {
        ...bucket,
        donations: dRows.length,
        items: dRows.reduce((s, d) => s + (Number(d.quantity) || 0), 0),
        assigned: rangeAssigned.filter((d) => inBucket(bucket, d.created_at)).length,
        released: rangeReleased.filter((d) => inBucket(bucket, d.released_at)).length,
      }
    })

    const byBarangay = {}
    const ensure = (name) => {
      const key = tidy(String(name || '').trim()) || 'Unspecified'
      byBarangay[key] = byBarangay[key] || { barangay: key, donations: 0, items: 0, assigned: 0, released: 0 }
      return byBarangay[key]
    }
    rangeDonations.forEach((d) => {
      const r = ensure(d.barangay)
      r.donations += 1
      r.items += Number(d.quantity) || 0
    })
    rangeAssigned.forEach((d) => { ensure(d.barangay).assigned += 1 })
    rangeReleased.forEach((d) => { ensure(d.barangay).released += 1 })

    const donorMap = {}
    rangeDonations.forEach((d) => {
      const key = d.donor_id || normName(d.donor_name) || 'anonymous'
      donorMap[key] = donorMap[key] || { name: d.donor_name || 'Anonymous', count: 0, items: 0 }
      donorMap[key].count += 1
      donorMap[key].items += Number(d.quantity) || 0
    })

    const householdMap = {}
    rangeReleased.forEach((d) => {
      const key = d.household_id || normName(d.household_head) || d.serial_number || 'unknown'
      householdMap[key] = householdMap[key] || {
        name: d.household_head || 'Unnamed household',
        barangay: tidy(String(d.barangay || '').trim()),
        items: [],
        releasedAt: d.released_at,
      }
      householdMap[key].items.push({
        item: d.item || '—',
        quantity: Number(d.quantity) || 0,
        unit: d.unit || '',
      })
      if (d.released_at && (!householdMap[key].releasedAt || d.released_at > householdMap[key].releasedAt)) {
        householdMap[key].releasedAt = d.released_at
      }
    })

    let label
    if (mode.key === 'days') label = weekLabel(start)
    else if (mode.key === 'weeks') label = `${summaryShortDate(start)} – ${summaryShortDate(addDays(end, -1))}, ${addDays(end, -1).getFullYear()}`
    else if (mode.key === 'months') label = `${start.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })} – ${addMonths(end, -1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
    else label = `${start.getFullYear()} – ${end.getFullYear() - 1}`

    return {
      mode: mode.key,
      modeLabel: mode.label,
      label,
      buckets: rows,
      barangays: Object.values(byBarangay).sort((a, b) => (b.donations + b.released) - (a.donations + a.released)),
      donors: Object.values(donorMap).sort((a, b) => b.items - a.items),
      households: Object.values(householdMap).sort((a, b) => String(a.name).localeCompare(String(b.name))),
      totals: {
        donations: rangeDonations.length,
        items: rangeDonations.reduce((s, d) => s + (Number(d.quantity) || 0), 0),
        assigned: rangeAssigned.length,
        released: rangeReleased.length,
        households: new Set(rangeReleased.map((d) => d.household_id).filter(Boolean)).size,
        donors: Object.keys(donorMap).length,
      },
    }
  }, [donations, distributions, summaryMode, weekStart])

  /* CSV for the tab that is open, so the file matches what staff see on screen. */
  function exportCsv() {
    const range = `${dateFrom || 'start'}_${dateTo || 'today'}`
    const stamp = new Date().toISOString().slice(0, 10)

    if (activeTab === 'weekly') {
      const header = ['Section', 'Date', 'Barangay', 'Name', 'Donations', 'Items', 'Aid assigned', 'Aid released', 'Item details']
      const rows = [
        ...weekly.buckets.map((d) => ['Period', d.label, '', '', d.donations, d.items, d.assigned, d.released, '']),
        ...weekly.barangays.map((b) => ['Barangay', '', b.barangay, '', b.donations, b.items, b.assigned, b.released, '']),
        ...weekly.donors.map((d) => ['Donor', '', '', d.name, d.count, d.items, '', '', '']),
        ...weekly.households.map((h) => [
          'Household', formatDateTime(h.releasedAt), h.barangay, h.name, '', h.items.length, '', h.items.length,
          h.items.map((i) => `${i.item}${i.quantity ? ` ${i.quantity} ${i.unit}` : ''}`).join('; '),
        ]),
      ]
      downloadCsv(`bantayayuda_summary_${weekly.mode}_${dayKey(weekStart)}.csv`, header, rows)
      return
    }

    if (activeTab === 'beneficiaries') {
      downloadCsv(
        `bantayayuda_beneficiaries_${range}.csv`,
        ['Serial', 'Household', 'Barangay', 'Item', 'Category', 'Quantity', 'Unit', 'Claim status', 'Assigned at', 'Released at', 'Released by'],
        beneficiaryDistributions.map((d) => [
          d.serial_number, d.household_head, d.barangay, d.item, d.category,
          d.quantity, d.unit, claimStatus(d),
          formatDateTime(d.created_at), formatDateTime(d.released_at), d.released_by,
        ])
      )
      return
    }

    if (activeTab === 'barangays') {
      downloadCsv(
        `bantayayuda_barangays_${range}.csv`,
        ['Barangay', 'Donations from', 'Aid given to', 'Households given aid'],
        barangaySummary.map((r) => [r.label, r.donations, r.distributions, r.households])
      )
      return
    }

    if (activeTab === 'donors') {
      downloadCsv(
        `bantayayuda_donors_${stamp}.csv`,
        ['Donor', 'Email', 'Item', 'Category', 'Quantity', 'Unit', 'Barangay', 'Date', 'Private', 'Sensitive'],
        donorSummaries.flatMap(({ donor, donations: list }) =>
          list.map((d) => [
            donor.full_name || d.donor_name, donor.email, d.item, d.category,
            d.quantity, d.unit, d.barangay, formatDateTime(d.created_at), d.is_private ? 'Yes' : 'No',
            isSensitiveDonation(d) ? 'Yes' : 'No',
          ])
        )
      )
      return
    }

    if (activeTab === 'stock') {
      downloadCsv(
        `bantayayuda_stock_${range}.csv`,
        ['Category', 'Item', 'Unit', 'Stock remaining', 'Given out in range'],
        stockStatus.map((r) => [r.category, r.item, r.unit, r.remaining, r.given_out])
      )
      return
    }

    if (activeTab === 'registry') {
      downloadCsv(
        `bantayayuda_donor_registry_${stamp}.csv`,
        ['Name', 'Email', 'Role', 'Archived', 'Registered'],
        donors.map((d) => [d.full_name, d.email, d.role, d.archived_at ? 'Yes' : 'No', formatDateTime(d.created_at)])
      )
      return
    }

    // Charts & insights (or any future tab): the donations behind the charts.
    downloadCsv(
      `bantayayuda_donations_${range}.csv`,
      ['Donor', 'Item', 'Category', 'Quantity', 'Unit', 'Barangay', 'Date', 'Status'],
      filteredDonations.map((d) => [
        d.donor_name, d.item, d.category, d.quantity, d.unit,
        d.barangay, formatDateTime(d.created_at), d.status,
      ])
    )
  }

  function toggleBeneficiary(key) {
    setOpenBeneficiaries((cur) => ({ ...cur, [key]: !cur[key] }))
  }

  function expandAllBeneficiaries() {
    const all = {}
    beneficiaryGroups.forEach((g) => { all[g.key] = true })
    setOpenBeneficiaries(all)
  }

  function toggleBeneficiaryBarangay(key) {
    setOpenBeneficiaryBarangays((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  /* The print-only report document is the print area. The shared helper hides
     the rest of the app and flattens the wrappers so long reports paginate. */
  const printRef = useRef(null)
  usePrintArea(printRef)

  function handlePrint() {
    printArea(printRef.current)
  }

  return (
    <div className="print-root">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .no-print { display: none !important; }
          [data-print-hide] { display: none !important; }
          /* Flatten the wrappers around the print document so content flows
             across pages instead of being clipped by flex/grid/overflow. */
          [data-print-keep] {
            display: block !important; position: static !important; inset: auto !important;
            height: auto !important; min-height: 0 !important; max-height: none !important;
            overflow: visible !important; padding: 0 !important; margin: 0 !important;
            width: auto !important; max-width: none !important; transform: none !important;
            background: none !important; box-shadow: none !important; border: 0 !important;
          }
        }
        @keyframes repFadeUp {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: none; }
        }
        .tab-fade { animation: repFadeUp .28s ease both; }
        @media (prefers-reduced-motion: reduce) { .tab-fade { animation: none; } }
      `}</style>

      {/* ── On-screen report UI (never printed) ── */}
      <div className="print:hidden">
      {/* ── Header ── */}
      <PageBanner
        title="Reports"
        description="Filter, search, export, or print for DSWD / LGU reporting."
        icon={<Icon path={icons.chart} className="h-6 w-6 sm:h-7 sm:w-7" />}
        className="no-print mb-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-admin-dark shadow transition duration-200 hover:-translate-y-0.5 hover:bg-white/90 hover:shadow-md active:translate-y-0"
          >
            <Icon path={icons.download} className="h-4 w-4" />
            Download CSV
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-admin-dark shadow transition duration-200 hover:-translate-y-0.5 hover:bg-white/90 hover:shadow-md active:translate-y-0"
          >
            <Icon path={icons.print} className="h-4 w-4" />
            Print report
          </button>
        </div>
      </PageBanner>

      {/* ── Filters: one tidy card ── */}
      <Card className="no-print mb-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Period: one segmented control, the current choice is highlighted */}
          <div className="flex w-full gap-1.5 overflow-x-auto rounded-xl border-2 border-admin/30 bg-admin-light/50 p-1.5 sm:w-auto sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {QUICK_OPTIONS.map((opt) => {
              const r = quickDates(opt.key)
              const active = dateFrom === r.from && dateTo === r.to
              return (
                <button
                  key={opt.key}
                  onClick={() => applyQuickRange(opt.key)}
                  className={`shrink-0 whitespace-nowrap rounded-lg border-2 px-3.5 py-2 text-xs font-extrabold transition-all duration-200 ${
                    active
                      ? 'border-admin bg-admin text-white shadow-md'
                      : 'border-line bg-white text-ink shadow-sm hover:border-admin hover:bg-admin-light hover:text-admin-dark'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          {activeDates.length > 0 && (
            <button
              onClick={() => setShowDays((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-3.5 py-2 text-xs font-bold transition-all duration-200 ${
                showDays
                  ? 'border-admin bg-admin-light text-admin-dark'
                  : 'border-line bg-white text-ink shadow-sm hover:border-admin hover:text-admin-dark'
              }`}
            >
              <Icon path={icons.calendar} className="h-3.5 w-3.5" />
              Days with activity · {activeDates.length}
              <span className={`inline-block transition-transform duration-200 ${showDays ? 'rotate-180' : ''}`}>▾</span>
            </button>
          )}
        </div>

        {showDays && (
          <div className="tab-fade mt-3 flex flex-wrap gap-1.5 rounded-xl bg-black/[0.03] p-3">
            {activeDates.map(([day, count]) => {
              const active = dateFrom === day && dateTo === day
              return (
                <button
                  key={day}
                  onClick={() => { setDateFrom(day); setDateTo(day) }}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-all duration-200 ${
                    active
                      ? 'border-admin bg-admin text-white shadow-sm'
                      : 'border-line bg-white text-ink shadow-sm hover:-translate-y-0.5 hover:border-admin hover:text-admin-dark'
                  }`}
                >
                  {formatDayLabel(day)} · {count}
                </button>
              )
            })}
          </div>
        )}

        {/* Custom range + search */}
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_auto_1fr]">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-faint">From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/20"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-faint">To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/20"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-faint">
              Search (serial no., name, barangay, item)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">
                <Icon path={icons.search} className="h-4 w-4" />
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. MF-2026-117072 or Rivera"
                className="w-full rounded-lg border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/20"
              />
            </div>
          </div>
        </div>

        {(dateFrom || dateTo || search) && (
          <div className="tab-fade mt-3 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3 text-[11px]">
            <span className="font-semibold text-muted">Active filters:</span>
            {(dateFrom || dateTo) && (
              <span className="rounded-full bg-admin-light px-2.5 py-1 font-semibold text-admin-dark">
                {dateFrom || '…'} → {dateTo || '…'}
              </span>
            )}
            {search && (
              <span className="rounded-full bg-admin-light px-2.5 py-1 font-semibold text-admin-dark">“{search}”</span>
            )}
            <button
              onClick={() => { setDateFrom(''); setDateTo(''); setSearch('') }}
              className="ml-auto font-semibold text-faint transition hover:text-admin"
            >
              Clear all ✕
            </button>
          </div>
        )}
      </Card>

      {archiveNotice && (
        <div className="no-print mb-3 flex items-start justify-between gap-3 rounded-lg border border-beneficiary-dark bg-beneficiary-light px-4 py-2.5 text-xs font-semibold text-beneficiary-dark">
          <span>✓ {archiveNotice}</span>
          <button
            type="button"
            onClick={() => setArchiveNotice('')}
            aria-label="Dismiss"
            className="shrink-0 text-beneficiary-dark/70 hover:text-beneficiary-dark"
          >
            ✕
          </button>
        </div>
      )}
      {archiveError && (
        <div className="no-print mb-3 flex items-start justify-between gap-3 rounded-lg bg-warn-bg px-4 py-2.5 text-xs font-semibold text-warn-text">
          <span>{archiveError}</span>
          <button
            type="button"
            onClick={() => setArchiveError('')}
            aria-label="Dismiss"
            className="shrink-0 text-warn-text/70 hover:text-warn-text"
          >
            ✕
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-faint">Loading report data…</p>
      ) : (
        <>
          {/* ── Summary numbers (always visible, not tabs) ── */}
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
            {[
              {
                label: 'Donations in range', value: filteredDonations.length, accent: 'var(--tone-blue)', icon: 'gift',
                tab: 'donors', tabLabel: 'Donors',
              },
              {
                label: 'Distribution records',
                value: filteredDistributions.length,
                accent: 'var(--tone-green)',
                icon: 'truck',
                tab: 'beneficiaries',
                tabLabel: 'Beneficiaries',
                sub: (
                  <>
                    <span className="font-bold text-donor-dark">{claimCounts.claimed} claimed</span>
                    <span className="text-faint"> · </span>
                    <span className="font-bold text-warn-text">{claimCounts.unclaimed} unclaimed</span>
                  </>
                ),
              },
              {
                label: 'Beneficiaries registered', value: beneficiariesRegisteredCount, accent: 'var(--tone-teal)', icon: 'users',
                tab: 'beneficiaries', tabLabel: 'Beneficiaries',
              },
              {
                label: 'Total items in records',
                value: totalItemsGivenOut,
                accent: 'var(--tone-amber)',
                icon: 'box',
                tab: 'stock',
                tabLabel: 'Stock status',
                sub: (
                  <>
                    <span className="font-bold text-donor-dark">{claimCounts.claimedItems} claimed</span>
                    <span className="text-faint"> · </span>
                    <span className="font-bold text-warn-text">{claimCounts.unclaimedItems} unclaimed</span>
                  </>
                ),
              },
            ].map((c) => {
              const active = activeTab === c.tab
              return (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => openTab(c.tab, { resetItemFilter: c.tab === 'beneficiaries' })}
                  aria-label={`${c.label}: ${c.value}. Open ${c.tabLabel}.`}
                  title={`Open ${c.tabLabel}`}
                  className={`group w-full cursor-pointer rounded-card bg-white px-4 py-3.5 text-left shadow-[0_2px_6px_rgba(0,0,0,0.06)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_14px_rgba(0,0,0,0.10)] focus:outline-none focus-visible:ring-2 focus-visible:ring-admin/50 print:break-inside-avoid print:cursor-auto ${
                    active ? 'ring-2 ring-admin/25' : ''
                  }`}
                  style={{ borderTop: `4px solid ${c.accent}` }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-faint">{c.label}</div>
                      <div className="mt-1 text-2xl font-extrabold leading-none text-ink">
                        <CountUp value={c.value} />
                      </div>
                      {c.sub && <div className="mt-1.5 text-[10px] leading-tight">{c.sub}</div>}
                      <div
                        className="no-print mt-1.5 text-[10px] font-bold opacity-70 transition group-hover:opacity-100"
                        style={{ color: c.accent }}
                      >
                        Open {c.tabLabel} →
                      </div>
                    </div>
                    <span
                      className="no-print flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/5 transition group-hover:bg-black/10"
                      style={{ color: c.accent }}
                    >
                      <Icon path={icons[c.icon]} className="h-5 w-5" />
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* ── Tabs: only one section shows at a time.
              On a phone they wrap into a two-column grid so every tab is visible
              without sideways scrolling. ── */}
          <div ref={tabsRef} className="no-print mb-3 grid scroll-mt-4 grid-cols-2 gap-2 rounded-2xl border border-line bg-white p-2 shadow-[0_2px_8px_rgba(0,0,0,0.10)] sm:flex sm:flex-wrap">
            {[
              { key: 'charts', label: 'Charts & insights', icon: 'chart' },
              { key: 'weekly', label: 'Summary', icon: 'calendar' },
              { key: 'stock', label: 'Stock status', icon: 'box', badge: needsAttentionCount > 0 ? needsAttentionCount : null, warn: true },
              { key: 'beneficiaries', label: 'Beneficiaries', icon: 'users', badge: beneficiariesRegisteredCount },
              { key: 'barangays', label: 'Barangay summary', icon: 'map' },
              { key: 'donors', label: 'Donors', icon: 'gift', badge: donorSummaries.length },
              { key: 'registry', label: 'Donor registry', icon: 'idcard', badge: donors.filter((d) => !d.archived_at).length },
            ].map((tab) => {
              const active = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  onClick={() => openTab(tab.key, { resetItemFilter: tab.key === 'beneficiaries' })}
                  className={`flex w-full min-w-0 items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left text-xs font-extrabold transition-all duration-200 sm:w-auto sm:shrink-0 sm:whitespace-nowrap ${
                    active
                      ? 'border-admin bg-admin text-white shadow-md'
                      : 'border-line bg-cream/60 text-ink hover:border-admin hover:bg-admin-light hover:text-admin-dark'
                  }`}
                >
                  <Icon path={icons[tab.icon]} className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 truncate">{tab.label}</span>
                  {tab.badge != null && tab.badge !== '' && (
                    <span
                      className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none sm:ml-0 ${
                        active
                          ? 'bg-white/25 text-white'
                          : tab.warn
                            ? 'bg-warn-bg text-warn-text'
                            : 'bg-ink/10 text-ink'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* ── Charts: barangay coverage, most stocked items, donations this month ── */}
          <div className={`rounded-card ${activeTab === 'charts' ? 'block' : 'hidden'}`}>
            <ReportCharts
              donations={donations}
              distributions={filteredDistributions}
              inventory={inventory}
              beneficiaries={beneficiaries}
            />
          </div>

          {/* ── Summary: days / weeks / months / years, per barangay, per donor ── */}
          <div className={`rounded-card ${activeTab === 'weekly' ? 'block' : 'hidden'}`}>
            <Card className="mb-6 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-ink">Summary</h2>
                  <p className="text-[11px] text-faint">
                    Donations, aid assigned, and aid released · not affected by the date filter above.
                  </p>
                </div>
                <div className="no-print flex flex-wrap items-center gap-2">
                  <div className="flex rounded-lg border border-line bg-white p-0.5">
                    {SUMMARY_MODES.map((m) => (
                      <button
                        key={m.key}
                        onClick={() => setSummaryMode(m.key)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                          summaryMode === m.key
                            ? 'bg-admin text-white shadow-sm'
                            : 'text-muted hover:bg-admin-light hover:text-admin-dark'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => shiftSummary(-1)}
                    className="rounded-lg border-2 border-line bg-white px-3 py-1.5 text-xs font-bold text-ink shadow-sm transition hover:border-admin hover:bg-admin-light hover:text-admin-dark"
                  >
                    ← Previous
                  </button>
                  <span className="min-w-[9.5rem] text-center text-xs font-extrabold text-ink">
                    {weekly.label}
                  </span>
                  <button
                    onClick={() => shiftSummary(1)}
                    className="rounded-lg border-2 border-line bg-white px-3 py-1.5 text-xs font-bold text-ink shadow-sm transition hover:border-admin hover:bg-admin-light hover:text-admin-dark"
                  >
                    Next →
                  </button>
                  <button
                    onClick={() => setWeekStart(new Date())}
                    className="rounded-lg bg-admin px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-admin-dark"
                  >
                    Latest
                  </button>
                </div>
              </div>

              {/* Totals for the selected period */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  ['Donations', weekly.totals.donations],
                  ['Items donated', weekly.totals.items],
                  ['Aid assigned', weekly.totals.assigned],
                  ['Aid released', weekly.totals.released],
                  ['Households served', weekly.totals.households],
                  ['Donors', weekly.totals.donors],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-line-soft bg-cream/50 px-3 py-2">
                    <div className="text-lg font-extrabold leading-none text-ink">{value}</div>
                    <div className="mt-1 text-[10px] font-semibold text-faint">{label}</div>
                  </div>
                ))}
              </div>

              {/* Graphical summary for the selected period */}
              <div className="mt-5 rounded-xl border border-line-soft bg-cream/40 p-3">
                <SummaryChart rows={weekly.buckets} picked={summaryPick} onPick={setSummaryPick} />
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] font-semibold text-muted">
                  {SUMMARY_SERIES.map((s) => (
                    <span key={s.key} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                      {s.label}
                    </span>
                  ))}
                  <span className="text-faint">Tap a bar to see its numbers.</span>
                </div>
                {(() => {
                  const b = weekly.buckets.find((x) => x.key === summaryPick) || weekly.buckets[weekly.buckets.length - 1]
                  return b ? (
                    <div className="mt-2 rounded-lg bg-white px-3 py-2 text-[11px] text-muted">
                      <b className="text-ink">{b.label}</b> · {b.donations} donations · {b.items} items ·{' '}
                      {b.assigned} aid assigned · {b.released} aid released
                    </div>
                  ) : null
                })()}
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {/* Per barangay */}
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">Per barangay</h3>
                  {weekly.barangays.length === 0 ? (
                    <p className="text-xs text-faint">No activity in this period.</p>
                  ) : (
                    (() => {
                      const max = Math.max(1, ...weekly.barangays.map((x) => x.donations + x.assigned + x.released))
                      return (
                        <div className="space-y-1.5 rounded-xl border border-line-soft p-3">
                          {weekly.barangays.slice(0, 10).map((b) => {
                            const activity = b.donations + b.assigned + b.released
                            return (
                              <div key={b.barangay} className="flex items-center gap-2 text-[11px]">
                                <span className="w-24 shrink-0 truncate font-semibold text-ink" title={b.barangay}>{b.barangay}</span>
                                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-line-soft">
                                  <div className="h-full rounded-full" style={{ width: `${Math.max(4, (activity / max) * 100)}%`, background: 'var(--tone-teal)' }} />
                                </div>
                                <span className="w-24 shrink-0 text-right text-[10px] font-semibold text-faint" title="Donated · assigned · released">
                                  {b.donations} · {b.assigned} · {b.released}
                                </span>
                              </div>
                            )
                          })}
                          {weekly.barangays.length > 10 && (
                            <p className="pt-0.5 text-[10px] text-faint">+{weekly.barangays.length - 10} more barangays</p>
                          )}
                        </div>
                      )
                    })()
                  )}
                </div>

                {/* Per donor */}
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">Per donor</h3>
                  {weekly.donors.length === 0 ? (
                    <p className="text-xs text-faint">No donations in this period.</p>
                  ) : (
                    (() => {
                      const max = Math.max(1, ...weekly.donors.map((x) => x.items))
                      return (
                        <div className="space-y-1.5 rounded-xl border border-line-soft p-3">
                          {weekly.donors.slice(0, 10).map((d) => (
                            <div key={d.name} className="flex items-center gap-2 text-[11px]">
                              <span className="w-24 shrink-0 truncate font-semibold text-ink" title={d.name}>{d.name}</span>
                              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-line-soft">
                                <div className="h-full rounded-full" style={{ width: `${Math.max(4, (d.items / max) * 100)}%`, background: 'var(--tone-blue)' }} />
                              </div>
                              <span className="w-24 shrink-0 text-right text-[10px] font-semibold text-faint">
                                {d.count} don · {d.items} items
                              </span>
                            </div>
                          ))}
                          {weekly.donors.length > 10 && (
                            <p className="pt-0.5 text-[10px] text-faint">+{weekly.donors.length - 10} more donors</p>
                          )}
                        </div>
                      )
                    })()
                  )}
                </div>
              </div>

              {/* Households served */}
              <div className="mt-5">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">
                  Households served
                  {weekly.households.length > 0 && (
                    <span className="ml-1 font-semibold text-muted">({weekly.households.length})</span>
                  )}
                </h3>
                {weekly.households.length === 0 ? (
                  <p className="text-xs text-faint">No aid released in this period.</p>
                ) : (
                  <div className="space-y-1.5">
                    <div className={`space-y-1.5 ${showAllHouseholds ? 'max-h-80 overflow-y-auto pr-1' : ''}`}>
                      {(showAllHouseholds ? weekly.households : weekly.households.slice(0, 5)).map((h, i) => (
                        <div key={`${h.name}-${i}`} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line-soft px-3 py-2 text-[11px]">
                          <div className="min-w-0">
                            <span className="font-semibold text-ink">{h.name}</span>
                            <span className="text-faint"> · {h.barangay || '—'}</span>
                            <div className="truncate text-faint" title={h.items.map((it) => `${it.item}${it.quantity ? ` (${it.quantity} ${it.unit})` : ''}`).join(', ')}>
                              {h.items.map((it) => `${it.item}${it.quantity ? ` (${it.quantity} ${it.unit})` : ''}`).join(', ')}
                            </div>
                          </div>
                          <span className="shrink-0 text-faint">{formatDateTime(h.releasedAt)}</span>
                        </div>
                      ))}
                    </div>
                    {weekly.households.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllHouseholds((v) => !v)}
                        className="rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-admin-dark transition hover:bg-admin-light"
                      >
                        {showAllHouseholds ? 'Show less' : `Show all ${weekly.households.length}`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* ── Stock status: how much is left vs. how much was given out ── */}
          <div className={activeTab === 'stock' ? 'block' : 'hidden'}>
          <Card className="mb-6 p-5 print-area">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink">Stock status</h2>
                <p className="text-[11px] text-faint">
                  Big number = stock remaining now. "Given out" counts aid staff assigned in the selected date range;
                  assigning aid never changes stock.
                  <span className="no-print"> Tap an item to see who received it.</span>
                </p>
              </div>
            </div>

            <div className="no-print mb-4 flex flex-wrap gap-2">
              {[
                { key: 'all', label: `All items · ${stockStatus.length}` },
                { key: 'attention', label: `Needs attention · ${needsAttentionCount}` },
              ].map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setStockView(opt.key)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                    stockView === opt.key
                      ? 'border-admin bg-admin text-white'
                      : 'border-line bg-white text-ink shadow-sm hover:border-admin hover:text-admin-dark'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {stockGroups.length === 0 ? (
              <p className="text-xs text-faint">
                {stockView === 'attention' ? 'Nothing is low or out of stock right now.' : 'No inventory items found.'}
              </p>
            ) : (
              <div className="space-y-5">
                {stockGroups.map(([category, rows]) => {
                  const c = colorFor(category)
                  return (
                    <section key={category}>
                      <div
                        className="mb-2 flex items-center justify-between border-b pb-1.5"
                        style={{ borderColor: c.border }}
                      >
                        <h3
                          className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide"
                          style={{ color: c.accent }}
                        >
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.accent }} />
                          {category}
                        </h3>
                        <span className="text-[11px] font-semibold text-faint">
                          {rows.length} item{rows.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                        {rows.map((row) => {
                          const out = Number(row.remaining) <= 0
                          const handled = Number(row.remaining) + Number(row.given_out)
                          const pct = handled > 0 ? Math.min(100, (Number(row.given_out) / handled) * 100) : 0
                          return (
                            <button
                              key={row.id}
                              type="button"
                              onClick={() => showRecipientsOf(row.item)}
                              className="flex min-h-[150px] flex-col justify-between rounded-lg border border-t-4 p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md"
                              style={{
                                background: c.bg,
                                borderColor: c.border,
                                borderTopColor: c.accent,
                              }}
                            >
                              <div className="text-sm font-semibold leading-tight text-ink">{row.item}</div>

                              <div className="mt-2">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">
                                  Stock remaining
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                  <span
                                    className="text-2xl font-bold"
                                    style={{ color: out ? 'var(--tone-gray)' : c.accent }}
                                  >
                                    {row.remaining}
                                  </span>
                                  <span
                                    className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold"
                                    style={{ color: c.accent }}
                                  >
                                    {row.unit}
                                  </span>
                                </div>
                              </div>

                              <div className="mt-2">
                                <div className="flex justify-between text-[11px]">
                                  <span className="text-faint">Given out</span>
                                  <span className="font-bold text-ink">
                                    {row.given_out} {row.unit}
                                  </span>
                                </div>
                                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white">
                                  <div
                                    className="h-full rounded-full"
                                    style={{ width: `${pct}%`, background: c.accent }}
                                  />
                                </div>
                              </div>

                              <div className="mt-2 flex items-center justify-between gap-1">
                                <StockBadge qty={Number(row.remaining)} />
                                <span className="no-print text-[10px] font-semibold text-admin-dark">Who received? →</span>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  )
                })}
              </div>
            )}
          </Card>
          </div>

          {/* ── Distributions grouped by beneficiary (the serial number is theirs) ── */}
          <div className={`mb-6 rounded-card ${activeTab === 'beneficiaries' ? 'block' : 'hidden'}`}>
            <Card className="mb-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-ink">Beneficiaries &amp; what they received</h2>
                <p className="no-print text-[11px] text-faint">
                  All registered households are listed, including those not given aid yet, accounts still pending profile completion,
                  and households marked deceased. Transfers and deceased status show as notes here.
                  Tap one to see its records; archived records move to the Archive tab.
                </p>
                {itemFilter && (
                  <button
                    onClick={() => setItemFilter('')}
                    className="no-print mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-admin px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    Showing who received: {itemFilter} ✕
                  </button>
                )}
                <div className="no-print mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="rounded-full bg-donor-light px-2.5 py-1 text-donor-dark">
                    {claimCounts.claimed} claimed record{claimCounts.claimed === 1 ? '' : 's'}
                  </span>
                  <span className="rounded-full bg-warn-bg px-2.5 py-1 text-warn-text">
                    {claimCounts.unclaimed} unclaimed record{claimCounts.unclaimed === 1 ? '' : 's'}
                  </span>
                  <span className="text-faint">
                    ({claimCounts.claimedItems + claimCounts.unclaimedItems} item
                    {claimCounts.claimedItems + claimCounts.unclaimedItems === 1 ? '' : 's'} in range)
                  </span>
                </div>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  onClick={expandAllBeneficiaries}
                  className="inline-flex items-center rounded-lg border-2 border-line bg-white px-3 py-1.5 text-xs font-bold text-ink shadow-sm transition hover:border-admin hover:bg-admin-light hover:text-admin-dark"
                >
                  Expand all
                </button>
                <button
                  onClick={() => setOpenBeneficiaries({})}
                  className="inline-flex items-center rounded-lg border-2 border-line bg-white px-3 py-1.5 text-xs font-bold text-ink shadow-sm transition hover:border-admin hover:bg-admin-light hover:text-admin-dark"
                >
                  Collapse all
                </button>
              </div>
            </div>
            </Card>

            {beneficiaryGroups.length === 0 ? (
              <Card className="p-5">
                <p className="text-xs text-faint">No registered households or distributions match your filters.</p>
              </Card>
            ) : (
              <div className="space-y-3">
                <div className="no-print flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-muted">
                    {beneficiaryByBarangay.length} barangay{beneficiaryByBarangay.length === 1 ? '' : 's'}
                    {beneficiarySearchActive ? ' · showing matches' : ''}
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setOpenBeneficiaryBarangays(new Set(beneficiaryByBarangay.map((g) => g.key)))}
                      className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-admin-dark hover:border-admin"
                    >
                      Expand all barangays
                    </button>
                    <button
                      onClick={() => setOpenBeneficiaryBarangays(new Set())}
                      className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-muted hover:border-admin hover:text-admin-dark"
                    >
                      Collapse all
                    </button>
                  </div>
                </div>

                {beneficiaryByBarangay.map((bg) => {
                  const opened = beneficiarySearchActive || openBeneficiaryBarangays.has(bg.key)
                  return (
                    <div key={bg.key} className="overflow-hidden rounded-card border border-line-soft bg-white">
                      <button
                        type="button"
                        onClick={() => toggleBeneficiaryBarangay(bg.key)}
                        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-line-soft/30"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-bold text-ink">
                            Brgy. {bg.label}
                          </span>
                          <span className="block text-[10px] text-faint">
                            {bg.rows.length} record{bg.rows.length === 1 ? '' : 's'}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-admin-dark">
                          {opened ? 'Hide ▲' : 'Show ▼'}
                        </span>
                      </button>

                      <div className={`${opened ? 'grid' : 'hidden'} grid-cols-1 gap-3 border-t border-line-soft p-3 md:grid-cols-2 print:grid`}>
                        {bg.rows.map((group) => (
                          <BeneficiarySection
                            key={group.key}
                            group={group}
                            isOpen={!!openBeneficiaries[group.key]}
                            onToggleSection={() => toggleBeneficiary(group.key)}
                            openDistId={openDistId}
                            setOpenDistId={setOpenDistId}
                            editingDistId={editingDistId}
                            setEditingDistId={setEditingDistId}
                            onSaved={() => {
                              setEditingDistId(null)
                              loadAll()
                            }}
                            onArchiveRecord={archiveRecord}
                            onArchiveGroup={archiveGroup}
                            archiveBusy={archiveBusy}
                          />
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className={`rounded-card ${activeTab === 'barangays' ? 'block' : 'hidden'}`}>
          <Card className="mb-4 p-5">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">Barangay summary</h2>
            </div>
            <p className="mb-3 text-[11px] text-faint">
              <span className="font-semibold text-donor-dark">Donations</span> = came from that barangay.{' '}
              <span className="font-semibold text-beneficiary-dark">Given aid</span> = distributed to households there.
              Tap a box to see the items.
            </p>

            {unofficialBarangays.length > 0 && (
              <div className="mb-3 rounded-lg bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
                ⚠ {unofficialBarangays.map((r) => r.label).join(', ')} {unofficialBarangays.length === 1 ? "isn't" : "aren't"} in the
                official list of 22 barangays. Possible spelling differences, so they're counted separately.
              </div>
            )}

            {barangaySummary.length === 0 ? (
              <p className="text-xs text-faint">No donations or distributions in this date range.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {barangaySummary.map((row) => (
                  <BarangayBox
                    key={row.key}
                    row={row}
                    isOpen={!!openBarangays[row.key]}
                    onToggle={() => setOpenBarangays((cur) => ({ ...cur, [row.key]: !cur[row.key] }))}
                  />
                ))}
              </div>
            )}
          </Card>
          </div>

          <div className={`rounded-card ${activeTab === 'donors' ? 'block' : 'hidden'}`}>
          <Card className="mb-4 p-5">
            <h2 className="text-sm font-bold text-ink">Donors</h2>
            <p className="mb-3 text-[11px] text-faint">
              Registered donors and walk-in donors without an account. Tap a donor to see what they
              donated and when. Messages and replies are in the Messenger inbox.
            </p>
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-admin/20 bg-admin-light/50 px-3 py-2.5">
              <span className="mt-0.5 shrink-0 text-admin-dark">
                <Icon path={icons.shield} className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[11px] font-bold text-admin-dark">Data Privacy Act (RA 10173)</p>
                <p className="text-[11px] leading-relaxed text-muted">
                  Donor names and donation details are personal data. Blood and health-related donations are{' '}
                  <b className="text-ink">sensitive personal information</b> — view them only with the donor's
                  consent, and share them only with authorized staff. Never copy donor lists to personal phones,
                  chats, or email.
                </p>
              </div>
            </div>
            {donorSummaries.length === 0 ? (
              <p className="text-xs text-faint">
                No donations from donors yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {donorSummaries.map(({ donor, donations: theirDonations, noAccount }) => (
                  <DonorCard
                    key={donor.id}
                    donor={donor}
                    donations={theirDonations}
                    noAccount={noAccount}
                  />
                ))}
              </div>
            )}
          </Card>
          </div>

          {/* ── Registry: donor list and private donor list side by side ── */}
          <div className={`rounded-card print:hidden ${activeTab === 'registry' ? 'block' : 'hidden'}`}>
            <div className="grid grid-cols-1 gap-3 [&>*]:mb-0">
              <DonorRegistry donors={donors} donorBarangays={donorBarangayById} />
              <PrivateDonorList />
            </div>
          </div>
        </>
      )}
      </div>{/* ── end on-screen report UI ── */}

      {/* ── Print-only document: the formal report, plus the graphical summary when that tab is open ── */}
      <div ref={printRef} className="hidden print:block">
        {activeTab === 'weekly' && (
          <div className="mb-6 break-after-page text-black">
            <div className="mb-3 border-b-2 border-black pb-2">
              <h1 className="text-base font-bold uppercase">BantayAyuda – Summary Report</h1>
              <p className="text-[11px]">MSWDO Manolo Fortich, Bukidnon · {weekly.label}</p>
              <p className="text-[10px] text-gray-600">Generated {formatDateTime(new Date().toISOString())}</p>
            </div>

            <div className="mb-3 grid grid-cols-6 gap-1">
              {[
                ['Donations', weekly.totals.donations],
                ['Items donated', weekly.totals.items],
                ['Aid assigned', weekly.totals.assigned],
                ['Aid released', weekly.totals.released],
                ['Households served', weekly.totals.households],
                ['Donors', weekly.totals.donors],
              ].map(([label, value]) => (
                <div key={label} className="border border-gray-400 px-2 py-1.5">
                  <div className="text-[9px] font-semibold uppercase tracking-wide text-gray-600">{label}</div>
                  <div className="text-sm font-bold leading-none">{value}</div>
                </div>
              ))}
            </div>

            <h2 className="mb-1 text-xs font-bold">Activity per period</h2>
            <div className="mb-3 border border-gray-300 p-2">
              <PrintSummaryChart rows={weekly.buckets} />
              <div className="mt-1 flex flex-wrap gap-3 text-[8px] font-semibold text-gray-700">
                {PRINT_SERIES.map((s) => (
                  <span key={s.key} className="inline-flex items-center gap-1">
                    <span className="h-2 w-2" style={{ background: s.color }} />
                    {s.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <h2 className="mb-1 text-xs font-bold">Per barangay</h2>
                {weekly.barangays.length === 0 ? (
                  <p className="text-[9px] text-gray-600">No activity in this period.</p>
                ) : (
                  (() => {
                    const max = Math.max(1, ...weekly.barangays.map((x) => x.donations + x.assigned + x.released))
                    return (
                      <div className="space-y-1">
                        {weekly.barangays.slice(0, 12).map((b) => {
                          const activity = b.donations + b.assigned + b.released
                          return (
                            <div key={b.barangay} className="flex items-center gap-1 text-[9px]">
                              <span className="w-20 shrink-0 truncate font-semibold">{b.barangay}</span>
                              <span className="h-2 flex-1 border border-gray-400">
                                <span className="block h-full" style={{ width: `${Math.max(2, (activity / max) * 100)}%`, background: '#0E7490' }} />
                              </span>
                              <span className="w-16 shrink-0 text-right text-gray-700">
                                {b.donations} / {b.assigned} / {b.released}
                              </span>
                            </div>
                          )
                        })}
                        {weekly.barangays.length > 12 && (
                          <p className="text-[8px] text-gray-600">+{weekly.barangays.length - 12} more barangays</p>
                        )}
                      </div>
                    )
                  })()
                )}
              </div>

              <div>
                <h2 className="mb-1 text-xs font-bold">Per donor</h2>
                {weekly.donors.length === 0 ? (
                  <p className="text-[9px] text-gray-600">No donations in this period.</p>
                ) : (
                  (() => {
                    const max = Math.max(1, ...weekly.donors.map((x) => x.items))
                    return (
                      <div className="space-y-1">
                        {weekly.donors.slice(0, 12).map((d) => (
                          <div key={d.name} className="flex items-center gap-1 text-[9px]">
                            <span className="w-20 shrink-0 truncate font-semibold">{d.name}</span>
                            <span className="h-2 flex-1 border border-gray-400">
                              <span className="block h-full" style={{ width: `${Math.max(2, (d.items / max) * 100)}%`, background: '#2563A8' }} />
                            </span>
                            <span className="w-16 shrink-0 text-right text-gray-700">
                              {d.count} · {d.items}
                            </span>
                          </div>
                        ))}
                        {weekly.donors.length > 12 && (
                          <p className="text-[8px] text-gray-600">+{weekly.donors.length - 12} more donors</p>
                        )}
                      </div>
                    )
                  })()
                )}
              </div>
            </div>

            <h2 className="mb-1 mt-3 text-xs font-bold">Households served ({weekly.households.length})</h2>
            {weekly.households.length === 0 ? (
              <p className="text-[9px] text-gray-600">No aid released in this period.</p>
            ) : (
              <div>
                {weekly.households.map((h, i) => (
                  <div key={`${h.name}-${i}`} className="flex justify-between gap-2 border-b border-gray-300 py-0.5 text-[9px]">
                    <span className="min-w-0">
                      <b>{h.name}</b> · {h.barangay || '—'} ·{' '}
                      {h.items.map((it) => `${it.item}${it.quantity ? ` (${it.quantity} ${it.unit})` : ''}`).join(', ')}
                    </span>
                    <span className="shrink-0 text-gray-600">{formatDateTime(h.releasedAt)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-8 grid grid-cols-2 gap-8 text-[10px]">
              <div>Prepared by: ______________________________</div>
              <div>Noted by: ______________________________</div>
            </div>
          </div>
        )}

        <PrintableReport
          donations={filteredDonations}
          distributions={filteredDistributions}
          inventory={inventory}
          beneficiaries={beneficiaries}
          dateFrom={dateFrom}
          dateTo={dateTo}
        />
      </div>
    </div>
  )
}