import { useEffect, useMemo, useRef, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import Button from '../../components/ui/Button.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { CATEGORIES, UNITS } from './DonationsTab.jsx'
import ReportCharts from './ReportCharts.jsx'
import DonorRegistry from './DonorRegistry.jsx'
import PrivateDonorList from './PrivateDonorList.jsx'
import { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'
import { supabase } from '../../lib/supabase.js'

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

function downloadCsv(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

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
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  gift: <><path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" /><path d="M2 7h20v5H2z" /><path d="M12 22V7" /><path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" /><path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" /></>,
  truck: <><path d="M1 6h13v10H1z" /><path d="M14 9h4l3 3v4h-7" /><circle cx="6" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  box: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></>,
  map: <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  idcard: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2" /><path d="M6 16c0-1.7 1.3-3 3-3s3 1.3 3 3M14 10h4M14 14h4" /></>,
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

/* One color family per category so every box is easy to tell apart */
const CATEGORY_COLORS = {
  'Food & Nutrition':              { bg: '#FFF4E5', border: '#F5D5A8', accent: '#D97706' },
  'Hygiene & Personal Care':       { bg: '#E8F3FD', border: '#B9D9F5', accent: '#2563A8' },
  'Medical & Health Supplies':     { bg: '#FDECEC', border: '#F3BDBD', accent: '#C0392B' },
  'Clothing & Linens':             { bg: '#F3ECFB', border: '#D9C6F0', accent: '#7C3AED' },
  'Shelter & Survival Gear':       { bg: '#E9F6EC', border: '#BFE3C8', accent: '#2F855A' },
  'Education & Child Development': { bg: '#E6F7F6', border: '#B5E3DF', accent: '#0F8B8D' },
}
const FALLBACK_COLORS = [
  { bg: '#FCE9F3', border: '#F1BFDA', accent: '#C2378A' },
  { bg: '#EEF1F4', border: '#CBD2DA', accent: '#4A5568' },
  { bg: '#FFF9DB', border: '#F0E29A', accent: '#B7950B' },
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

function ReplyForm({ flag, onReplied, recipient = 'donor' }) {
  const [open, setOpen] = useState(false)
  const [reply, setReply] = useState(flag.admin_reply || '')
  const [saving, setSaving] = useState(false)

  async function submit() {
    if (!reply.trim()) return
    setSaving(true)
    const { error } = await supabase
      .from('donation_flags')
      .update({ admin_reply: reply.trim(), replied_at: new Date().toISOString() })
      .eq('id', flag.id)
    setSaving(false)
    if (!error) {
      setOpen(false)
      onReplied?.()
    }
  }

  if (flag.admin_reply && !open) {
    return (
      <div className="mt-1">
        <div className="rounded-lg bg-beneficiary-light px-3 py-2 text-[11px] text-beneficiary-dark">
          Your reply: "{flag.admin_reply}"
        </div>
        <button
          onClick={() => setOpen(true)}
          className="mt-1 text-[11px] font-semibold text-faint hover:text-admin"
        >
          Edit reply
        </button>
      </div>
    )
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-1 text-[11px] font-semibold text-admin-dark"
      >
        Reply to {recipient}
      </button>
    )
  }

  return (
    <div className="mt-1">
      <textarea
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        placeholder={
          recipient === 'household'
            ? 'e.g. We checked your record. Please visit the MSWDO to update your household details.'
            : 'e.g. Corrected the quantity to 25kg, thank you for flagging.'
        }
        rows={2}
        className="w-full rounded-lg border border-line bg-white px-3 py-2 text-xs outline-none focus:border-admin"
      />
      <div className="mt-1 flex gap-2">
        <button
          onClick={submit}
          disabled={saving}
          className="rounded-lg bg-admin px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
        >
          {saving ? 'Sending…' : 'Send reply'}
        </button>
        <button
          onClick={() => setOpen(false)}
          className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-faint"
        >
          Cancel
        </button>
      </div>
    </div>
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
    <div
      className={`overflow-hidden rounded-card bg-white shadow-[0_2px_6px_rgba(0,0,0,0.08)] ${
        isOpen ? 'md:col-span-2 print:col-span-1' : ''
      }`}
    >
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
                  <span className="font-bold text-admin-dark">Batch Management → Individual aid</span>{' '}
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
      style={{ borderTopColor: row.official ? '#4A7A2E' : '#E8A33D' }}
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

/* ── One donor as a tappable card: donations grouped by item, plus their comments ── */
function DonorCard({ donor, donations, flags, onArchiveFlag, busyFlagId, onReplied }) {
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

  const unreplied = flags.filter((f) => !f.admin_reply).length
  const latest = donations[0]?.created_at

  return (
    <div
      className={`overflow-hidden rounded-card border border-line-soft bg-white ${
        open ? 'md:col-span-2' : ''
      }`}
    >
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
            <div className="truncate text-sm font-bold text-ink">{name}</div>
            <div className="truncate text-[11px] text-faint">{donor.email}</div>
            {latest && <div className="text-[11px] text-faint">Last donated: {formatDateTime(latest)}</div>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-lg bg-donor-light px-3 py-1.5 text-center text-donor-dark">
            <span className="block text-xl font-bold leading-none">{donations.length}</span>
            <span className="text-[10px] font-semibold">donation{donations.length === 1 ? '' : 's'}</span>
          </span>
          {flags.length > 0 && (
            <span className="rounded-full bg-warn-bg px-2 py-0.5 text-[10px] font-bold text-warn-text">
              {unreplied > 0 ? `${unreplied} to reply` : `${flags.length} comment${flags.length === 1 ? '' : 's'}`}
            </span>
          )}
        </div>
      </div>

      {open && (
        <div className="border-t border-line-soft bg-line-soft/30 p-4">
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
                        <div className="truncate text-sm font-semibold text-ink">{g.item}</div>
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
                        <div key={d.id} className="text-xs text-muted">
                          • {d.item} {d.quantity ? `(${d.quantity} ${d.unit || ''})` : ''} — Brgy. {tidy(d.barangay)} —{' '}
                          <span className="text-faint">{formatDateTime(d.created_at)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {flags.length > 0 && (
            <div className={`${donations.length > 0 ? 'mt-4 border-t border-line-soft pt-3' : ''}`}>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Comments</div>
              <div className="space-y-3">
                {flags.map((f) => (
                  <div key={f.id}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="rounded-lg bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
                        "{f.message}"{' '}
                        <span className="text-faint">— {formatDateTime(f.created_at)}</span>
                      </div>
                      <button
                        onClick={() => {
                          if (confirm('Archive this comment? It will move to the Archive tab.')) {
                            onArchiveFlag(f.id)
                          }
                        }}
                        disabled={busyFlagId === f.id}
                        className="shrink-0 rounded-lg bg-admin px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-admin-dark disabled:opacity-50"
                      >
                        {busyFlagId === f.id ? 'Archiving…' : 'Archive'}
                      </button>
                    </div>
                    <ReplyForm flag={f} onReplied={onReplied} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── One household's comments/concerns, with reply + archive ── */
function BeneficiaryCommentCard({ group, onArchiveFlag, busyFlagId, onReplied }) {
  const [open, setOpen] = useState(false)
  const unreplied = group.flags.filter((f) => !f.admin_reply).length
  const name = tidy(group.household?.household_head) || 'Unnamed household'
  const barangay = tidy(group.household?.barangay)

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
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
            <div className="truncate text-sm font-bold text-ink">{name}</div>
            <div className="truncate text-[11px] text-faint">
              {barangay ? `Barangay ${barangay}` : 'Beneficiary household'}
            </div>
            <div className="text-[11px] text-faint">
              {group.flags.length} message{group.flags.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            unreplied > 0 ? 'bg-warn-bg text-warn-text' : 'bg-beneficiary-light text-beneficiary-dark'
          }`}>
            {unreplied > 0 ? `${unreplied} to reply` : 'Replied'}
          </span>
          <span className="text-[10px] font-semibold text-faint">{open ? 'Hide' : 'Open'}</span>
        </div>
      </div>

      {open && (
        <div className="space-y-3 border-t border-line-soft bg-line-soft/30 p-4">
          {group.flags.map((f) => (
            <div key={f.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="rounded-lg bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
                  "{f.message}"{' '}
                  <span className="text-faint">— {formatDateTime(f.created_at)}</span>
                </div>
                <button
                  onClick={() => {
                    if (confirm('Archive this comment? It will move to the Archive tab.')) {
                      onArchiveFlag(f.id)
                    }
                  }}
                  disabled={busyFlagId === f.id}
                  className="shrink-0 rounded-lg bg-admin px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-admin-dark disabled:opacity-50"
                >
                  {busyFlagId === f.id ? 'Archiving…' : 'Archive'}
                </button>
              </div>
              <ReplyForm flag={f} onReplied={onReplied} recipient="household" />
            </div>
          ))}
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
  const [flags, setFlags] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyFlagId, setBusyFlagId] = useState(null)
  const [archiveBusy, setArchiveBusy] = useState(null) // `record-<id>` | `group-<key>`
  const [archiveNotice, setArchiveNotice] = useState('')
  const [archiveError, setArchiveError] = useState('')
  const [openDistId, setOpenDistId] = useState(null)
  const [editingDistId, setEditingDistId] = useState(null)
  const [openBeneficiaries, setOpenBeneficiaries] = useState({})
  const [itemFilter, setItemFilter] = useState('') // tapped stock item -> show who received it
  const [stockView, setStockView] = useState('all') // 'all' | 'attention'
  const [openBarangays, setOpenBarangays] = useState({})
  const [activeTab, setActiveTab] = useState('charts') // 'charts' | 'stock' | 'beneficiaries' | 'barangays' | 'donors' | 'registry'
  const [showDays, setShowDays] = useState(false) // collapsible "days with activity" shortcuts

  function showRecipientsOf(itemName) {
    setItemFilter(itemName)
    setOpenBeneficiaries({})
    setActiveTab('beneficiaries')
  }

  async function loadAll() {
    setLoading(true)
    const [donationsRes, distributionsRes, inventoryRes, donorsRes, beneficiariesRes, beneficiaryProfilesRes, flagsRes] = await Promise.all([
      supabase.from('donations').select('*').order('created_at', { ascending: false }),
      supabase.from('distributions').select('*').order('created_at', { ascending: false }),
      supabase.from('inventory').select('*').order('category', { ascending: true }).order('item', { ascending: true }),
      supabase.from('profiles').select('*').eq('role', 'donor'),
      supabase
        .from('beneficiaries')
        .select('id, household_head, barangay, contact_number, household_size, verification_status, status, previous_barangay, barangay_changed_at, deceased_at, status_note, created_at')
        .order('household_head'),
      // Same as the Beneficiary registry: accounts created before the household
      // form is finished still count as beneficiaries in the report.
      supabase
        .from('profiles')
        .select('id, email, full_name, username, role, created_at')
        .eq('role', 'beneficiary'),
      supabase
        .from('donation_flags')
        .select('*')
        .neq('status', 'archived')
        .order('created_at', { ascending: false }),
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
    setFlags(flagsRes.data || [])
    setLoading(false)
  }

  useEffect(() => {
    loadAll()
  }, [])

  async function archiveFlag(id) {
    setBusyFlagId(id)
    const { error } = await supabase
      .from('donation_flags')
      .update({ status: 'archived', archived_at: new Date().toISOString() })
      .eq('id', id)
    setBusyFlagId(null)
    if (!error) loadAll()
  }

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
      const created = d.created_at?.slice(0, 10)
      if (dateFrom && created < dateFrom) return false
      if (dateTo && created > dateTo) return false
      return true
    })
  }, [donations, dateFrom, dateTo])

  const dateFilteredDistributions = useMemo(() => {
    return distributions.filter((d) => {
      // Staff assign aid as confirmed in the Beneficiary registry. Released aid
      // stays confirmed too, with released_at recording the actual hand-over.
      if ((d.status || 'confirmed') !== 'confirmed') return false
      const created = d.created_at?.slice(0, 10)
      if (dateFrom && created < dateFrom) return false
      if (dateTo && created > dateTo) return false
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

      if (!map[key]) {
        map[key] = {
          key,
          household_head: d.household_head,
          barangay: d.barangay,
          latest: d.created_at,
          earliest: d.created_at,
          serial: d.serial_number || '',
          items: [],
          registered: false,
        }
      }
      map[key].items.push(d)
      if (new Date(d.created_at || 0) > new Date(map[key].latest || 0)) {
        map[key].latest = d.created_at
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
    return Object.values(map)
      .filter((g) => {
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
  }, [beneficiaries, beneficiaryDistributions, itemFilter, search])

  const beneficiariesRegisteredCount = beneficiaries.length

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
      const b = d.barangay || 'Unspecified'
      map[b] = map[b] || { barangay: b, distributions: 0 }
      map[b].distributions += 1
    })
    return Object.values(map).sort((a, b) => b.distributions - a.distributions)
  }, [filteredDistributions])

  /* One row per barangay: donations FROM it + aid given TO it (date range applies) */
  const barangaySummary = useMemo(() => {
    const officialByKey = {}
    BARANGAY_POSITIONS.forEach((b) => { officialByKey[b.name.trim().toLowerCase()] = b.name })

    const map = {}
    function ensure(raw) {
      const key = String(raw || '').trim().toLowerCase() || 'unspecified'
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
      const r = ensure(d.barangay)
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
  }, [filteredDonations, filteredDistributions])

  const unofficialBarangays = barangaySummary.filter((r) => !r.official && r.key !== 'unspecified')

  const uniqueHouseholds = useMemo(() => {
    return new Set(
      filteredDistributions
        .map((d) => d.serial_number || d.household_head)
        .filter(Boolean)
    ).size
  }, [filteredDistributions])

  const donorSummaries = useMemo(() => {
    return donors
      .map((donor) => {
        const theirDonations = donations.filter((d) => d.donor_id === donor.id && d.status !== 'archived')
        const theirFlags = flags.filter((f) => f.donor_id === donor.id)
        return { donor, donations: theirDonations, flags: theirFlags }
      })
      .filter((s) => s.donations.length > 0 || s.flags.length > 0)
      .sort((a, b) => new Date(b.donations[0]?.created_at || 0) - new Date(a.donations[0]?.created_at || 0))
  }, [donors, donations, flags])

  const beneficiaryCommentGroups = useMemo(() => {
    const byHousehold = new Map()
    const householdById = new Map(beneficiaries.map((b) => [b.id, b]))
    flags
      .filter((f) => f.beneficiary_id)
      .forEach((f) => {
        if (!byHousehold.has(f.beneficiary_id)) {
          byHousehold.set(f.beneficiary_id, {
            id: f.beneficiary_id,
            household: householdById.get(f.beneficiary_id) || null,
            flags: [],
          })
        }
        byHousehold.get(f.beneficiary_id).flags.push(f)
      })
    return [...byHousehold.values()].sort(
      (a, b) => new Date(b.flags[0]?.created_at || 0) - new Date(a.flags[0]?.created_at || 0)
    )
  }, [beneficiaries, flags])

  function exportDistributionsCsv() {
    const rows = filteredDistributions.map((d) => ({
      ...d,
      claim_status: claimStatus(d),
      released_at_label: d.released_at ? formatDateTime(d.released_at) : '',
    }))
    const csv = toCsv(rows, [
      { key: 'created_at', label: 'Date & time' },
      { key: 'serial_number', label: 'Serial number' },
      { key: 'household_head', label: 'Household head' },
      { key: 'barangay', label: 'Barangay' },
      { key: 'category', label: 'Category' },
      { key: 'item', label: 'Item' },
      { key: 'quantity', label: 'Quantity' },
      { key: 'unit', label: 'Unit' },
      { key: 'claim_status', label: 'Claim status' },
      { key: 'released_at_label', label: 'Released at' },
      { key: 'status', label: 'Status' },
    ])
    downloadCsv(`distributions_report_${dateFrom || 'all'}_${dateTo || 'all'}.csv`, csv)
  }

  function exportBarangaySummaryCsv() {
    const csv = toCsv(barangaySummary, [
      { key: 'label', label: 'Barangay' },
      { key: 'donations', label: 'Donations from barangay' },
      { key: 'confirmed', label: 'Confirmed' },
      { key: 'distributions', label: 'Distribution records' },
      { key: 'households', label: 'Households given aid' },
    ])
    downloadCsv(`barangay_summary_${dateFrom || 'all'}_${dateTo || 'all'}.csv`, csv)
  }

  function exportStockStatusCsv() {
    const csv = toCsv(stockStatus, [
      { key: 'category', label: 'Category' },
      { key: 'item', label: 'Item' },
      { key: 'unit', label: 'Unit' },
      { key: 'remaining', label: 'Stock remaining' },
      { key: 'given_out', label: 'Given out (in range)' },
    ])
    downloadCsv(`stock_status_${dateFrom || 'all'}_${dateTo || 'all'}.csv`, csv)
  }

  function toggleBeneficiary(key) {
    setOpenBeneficiaries((cur) => ({ ...cur, [key]: !cur[key] }))
  }

  function expandAllBeneficiaries() {
    const all = {}
    beneficiaryGroups.forEach((g) => { all[g.key] = true })
    setOpenBeneficiaries(all)
  }

  const rootRef = useRef(null)

  /* While printing: hide everything outside the Reports page (sidebar, top bar,
     background images) and flatten the wrappers so nothing gets clipped. */
  useEffect(() => {
    let marked = []
    function mark() {
      const root = rootRef.current
      if (!root) return
      let node = root
      while (node && node !== document.body) {
        const parent = node.parentElement
        if (!parent) break
        node.setAttribute('data-print-keep', '')
        marked.push(node)
        Array.from(parent.children).forEach((sib) => {
          if (sib !== node && sib.tagName !== 'STYLE' && sib.tagName !== 'SCRIPT') {
            sib.setAttribute('data-print-hide', '')
            marked.push(sib)
          }
        })
        node = parent
      }
      root.removeAttribute('data-print-keep')
    }
    function unmark() {
      marked.forEach((n) => { n.removeAttribute('data-print-keep'); n.removeAttribute('data-print-hide') })
      marked = []
    }
    window.addEventListener('beforeprint', mark)
    window.addEventListener('afterprint', unmark)
    return () => {
      window.removeEventListener('beforeprint', mark)
      window.removeEventListener('afterprint', unmark)
      unmark()
    }
  }, [])

  function handlePrint() {
    expandAllBeneficiaries()
    // Give React a tick to render expanded sections before the print dialog opens.
    setTimeout(() => window.print(), 50)
  }

  return (
    <div ref={rootRef} className="print-root">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          .no-print { display: none !important; }
          html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          [data-print-hide] { display: none !important; }
          /* every wrapper around this page: flatten so content flows across pages */
          [data-print-keep] {
            display: block !important; position: static !important; inset: auto !important;
            height: auto !important; min-height: 0 !important; max-height: none !important;
            overflow: visible !important; padding: 0 !important; margin: 0 !important;
            width: auto !important; max-width: none !important; transform: none !important;
            background: none !important; box-shadow: none !important; border: 0 !important;
          }
          .print-root, .print-root * { box-shadow: none !important; animation: none !important; transition: none !important; }
          .print-root { color: #111; font-size: 12px; }
          /* cards: plain thin outline, never split across two pages */
          .print-root .rounded-card, .print-root [class*="rounded-2xl"], .print-root [class*="rounded-xl"] {
            border-radius: 6px !important;
          }
          .print-root .rounded-card:not(.tab-fade) { background: #fff !important; border: 1px solid #cfcfc8 !important; }
          .print-root .rounded-card:not(.tab-fade), .print-root li, .print-root tr { break-inside: avoid; page-break-inside: avoid; }
          .print-root h1, .print-root h2 { break-after: avoid; }
          .print-root .max-h-44 { max-height: none !important; overflow: visible !important; }
          .print-root [class*="backdrop-blur"] { backdrop-filter: none !important; }
        }
        @keyframes repFadeUp {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: none; }
        }
        .tab-fade { animation: repFadeUp .28s ease both; }
        @media (prefers-reduced-motion: reduce) { .tab-fade { animation: none; } }
      `}</style>

      {/* ── Header ── */}
      <PageBanner
        title="Reports"
        description="Filter, search, export, or print for DSWD / LGU reporting."
        icon={<Icon path={icons.chart} className="h-6 w-6 sm:h-7 sm:w-7" />}
        className="no-print mb-3"
      >
        <button
          onClick={handlePrint}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-admin-dark shadow transition duration-200 hover:-translate-y-0.5 hover:bg-white/90 hover:shadow-md active:translate-y-0"
        >
          <Icon path={icons.print} className="h-4 w-4" />
          Print report
        </button>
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
                label: 'Donations in range', value: filteredDonations.length, accent: '#1d5fa8', icon: 'gift',
                tab: 'donors', tabLabel: 'Donors & comments',
              },
              {
                label: 'Distribution records',
                value: filteredDistributions.length,
                accent: '#2f855a',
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
                label: 'Beneficiaries registered', value: beneficiariesRegisteredCount, accent: '#0e7490', icon: 'users',
                tab: 'beneficiaries', tabLabel: 'Beneficiaries',
              },
              {
                label: 'Total items in records',
                value: totalItemsGivenOut,
                accent: '#b45309',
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
                  onClick={() => {
                    setActiveTab(c.tab)
                    if (c.tab === 'beneficiaries') setItemFilter('')
                  }}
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
              On a phone the tabs scroll sideways instead of stacking into 3 messy rows. ── */}
          <div className="no-print mb-3 flex gap-2 overflow-x-auto rounded-2xl border border-line bg-white p-2 shadow-[0_2px_8px_rgba(0,0,0,0.10)] sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { key: 'charts', label: 'Charts & insights', icon: 'chart' },
              { key: 'stock', label: 'Stock status', icon: 'box', badge: needsAttentionCount > 0 ? needsAttentionCount : null, warn: true },
              { key: 'beneficiaries', label: 'Beneficiaries', icon: 'users', badge: beneficiariesRegisteredCount },
              { key: 'barangays', label: 'Barangay summary', icon: 'map' },
              { key: 'donors', label: 'Donors & comments', icon: 'chat', badge: donorSummaries.length + beneficiaryCommentGroups.length },
              { key: 'registry', label: 'Donor registry', icon: 'idcard', badge: donors.length },
            ].map((tab) => {
              const active = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  onClick={() => {
                    setActiveTab(tab.key)
                    if (tab.key === 'beneficiaries') setItemFilter('')
                  }}
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-2 px-3.5 py-2.5 text-xs font-extrabold transition-all duration-200 ${
                    active
                      ? 'border-admin bg-admin text-white shadow-md'
                      : 'border-line bg-cream/60 text-ink hover:border-admin hover:bg-admin-light hover:text-admin-dark'
                  }`}
                >
                  <Icon path={icons[tab.icon]} className="h-4 w-4" />
                  {tab.label}
                  {tab.badge != null && tab.badge !== '' && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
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
          <div className={`rounded-card print:block tab-fade ${activeTab === 'charts' ? 'block' : 'hidden'}`}>
            <ReportCharts
              donations={donations}
              distributions={filteredDistributions}
              inventory={inventory}
            />
          </div>

          {/* ── Stock status: how much is left vs. how much was given out ── */}
          <div className={`print:block tab-fade ${activeTab === 'stock' ? 'block' : 'hidden'}`}>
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
              <button
                onClick={exportStockStatusCsv}
                className="no-print inline-flex items-center rounded-lg border-2 border-admin bg-admin px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-admin-dark"
              >
                Export CSV ↓
              </button>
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
                                    style={{ color: out ? '#9A9A92' : c.accent }}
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
          <div className={`mb-6 rounded-card print:block tab-fade ${activeTab === 'beneficiaries' ? 'block' : 'hidden'}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
                <button
                  onClick={exportDistributionsCsv}
                  className="no-print inline-flex items-center rounded-lg border-2 border-admin bg-admin px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-admin-dark"
                >
                  Export CSV ↓
                </button>
              </div>
            </div>

            {beneficiaryGroups.length === 0 ? (
              <Card className="p-5">
                <p className="text-xs text-faint">No registered households or distributions match your filters.</p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 print:grid-cols-1">
                {beneficiaryGroups.map((group) => (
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
            )}
          </div>

          <div className={`rounded-card print:block tab-fade ${activeTab === 'barangays' ? 'block' : 'hidden'}`}>
          <Card className="mb-4 p-5">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">Barangay summary</h2>
              <button
                onClick={exportBarangaySummaryCsv}
                className="no-print inline-flex items-center rounded-lg border-2 border-admin bg-admin px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-admin-dark"
              >
                Export CSV ↓
              </button>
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

          <div className={`rounded-card print:block tab-fade ${activeTab === 'donors' ? 'block' : 'hidden'}`}>
          <Card className="mb-4 p-5">
            <h2 className="text-sm font-bold text-ink">Registered donors &amp; comments</h2>
            <p className="mb-4 text-[11px] text-faint">
              Tap a donor to see what they donated. Donor comments and beneficiary concerns are below.
              Archive a comment once it's been addressed. It moves to the Archive tab.
            </p>
            {donorSummaries.length === 0 ? (
              <p className="text-xs text-faint">
                No registered donors with linked donations or comments yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {donorSummaries.map(({ donor, donations: theirDonations, flags: theirFlags }) => (
                  <DonorCard
                    key={donor.id}
                    donor={donor}
                    donations={theirDonations}
                    flags={theirFlags}
                    onArchiveFlag={archiveFlag}
                    busyFlagId={busyFlagId}
                    onReplied={loadAll}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card className="mb-4 p-5">
            <h2 className="text-sm font-bold text-ink">Beneficiary comments &amp; concerns</h2>
            <p className="mb-4 text-[11px] text-faint">
              Messages sent from the beneficiary dashboard. Reply to the household or archive a concern once it's resolved.
            </p>
            {beneficiaryCommentGroups.length === 0 ? (
              <p className="text-xs text-faint">
                No beneficiary comments yet. Households can send a message from Help → Message the MSWDO.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {beneficiaryCommentGroups.map((group) => (
                  <BeneficiaryCommentCard
                    key={group.id}
                    group={group}
                    onArchiveFlag={archiveFlag}
                    busyFlagId={busyFlagId}
                    onReplied={loadAll}
                  />
                ))}
              </div>
            )}
          </Card>
          </div>

          {/* ── Registry: donor list and private donor list side by side ── */}
          <div className={`rounded-card print:hidden tab-fade ${activeTab === 'registry' ? 'block' : 'hidden'}`}>
            <div className="grid gap-3 lg:grid-cols-2 [&>*]:mb-0">
              <DonorRegistry donors={donors} donations={donations} />
              <PrivateDonorList />
            </div>
          </div>
        </>
      )}
    </div>
  )
}