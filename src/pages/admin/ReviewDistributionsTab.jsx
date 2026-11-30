import { useCallback, useEffect, useMemo, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import Badge from '../../components/ui/Badge.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import ClaimQr from '../../components/ClaimQr.jsx'
import QrScanField from '../../components/QrScanField.jsx'
import { supabase } from '../../lib/supabase.js'
import { parseClaimCode } from '../../lib/claimQr.js'
import { donorDisplayLabel } from '../../lib/donorDisplay.js'

const inputClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/15'

const MIGRATION = 'supabase/migrations/20261201_verified_assigned_aid.sql'

const STATUS_FILTERS = [
  { value: 'ready', label: 'Ready to release' },
  { value: 'released', label: 'Released' },
  { value: 'all', label: 'All' },
]

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const icons = {
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 19h2v2h-2z" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 5v6h-6" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  inbox: <><path d="M3 13l3-8h12l3 8" /><path d="M3 13v6h18v-6h-5l-1 2h-6l-1-2z" /></>,
}

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function migrationError(message) {
  return /release_distribution|function|column/i.test(String(message || ''))
    ? `One-time database setup needed. Run ${MIGRATION} in the Supabase SQL Editor, then try again.`
    : message || 'Could not release this aid. Check your connection and try again.'
}

/**
 * Staff no longer encode or approve a beneficiary-chosen claim. The household
 * is verified and the item assigned in the Beneficiary registry; the QR shown
 * in the beneficiary dashboard is scanned here to record the hand-over.
 */
export default function ReviewDistributionsTab() {
  const [rows, setRows] = useState([])
  const [donorNames, setDonorNames] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [statusFilter, setStatusFilter] = useState('ready')
  const [search, setSearch] = useState('')
  const [scanned, setScanned] = useState(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    setLoading(true)
    setError('')
    const [claimsRes, donationsRes] = await Promise.all([
      supabase
        .from('distributions')
        .select('*')
        .eq('status', 'confirmed')
        .order('created_at', { ascending: false })
        .limit(400),
      supabase
        .from('donations')
        .select('id, donor_name, is_private')
        .neq('status', 'archived'),
    ])

    if (claimsRes.error) {
      setError('Could not load assigned aid. Check your connection and try again.')
      setRows([])
    } else {
      setRows(claimsRes.data || [])
    }
    setDonorNames(
      Object.fromEntries(
        (donationsRes.data || []).map((d) => [d.id, donorDisplayLabel(d)])
      )
    )
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const lookup = useCallback(async (raw) => {
    const parsed = parseClaimCode(raw) || String(raw || '').trim().toUpperCase()
    if (!parsed) return
    setSearch(parsed)
    setNotice('')

    let row = rows.find((r) => String(r.serial_number || '').toUpperCase() === parsed)
    if (!row) {
      const { data, error: lookupError } = await supabase
        .from('distributions')
        .select('*')
        .eq('serial_number', parsed)
        .maybeSingle()
      if (lookupError) {
        setError(`Could not look up that code. ${lookupError.message}`)
        return
      }
      if (data) {
        row = data
        setRows((prev) => prev.some((r) => r.id === row.id) ? prev : [row, ...prev])
      }
    }

    setScanned(row || null)
    setNotice(
      row
        ? row.released_at
          ? `Code ${parsed} was already released on ${fmtDate(row.released_at)}.`
          : `Code ${parsed} found. Check the aid below, then confirm release.`
        : `No aid record found for ${parsed}.`
    )
  }, [rows])

  const counts = useMemo(() => ({
    ready: rows.filter((r) => !r.released_at).length,
    released: rows.filter((r) => !!r.released_at).length,
    total: rows.length,
  }), [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (statusFilter === 'ready' && row.released_at) return false
      if (statusFilter === 'released' && !row.released_at) return false
      if (!q) return true
      const typed = parseClaimCode(q) || q
      return [row.serial_number, row.household_head, row.barangay, row.item]
        .some((value) => String(value || '').toLowerCase().includes(typed.toLowerCase()))
    })
  }, [rows, search, statusFilter])

  async function release() {
    if (!scanned || busy) return
    if (scanned.released_at) {
      setNotice('This QR was already released.')
      return
    }
    if (!window.confirm(
      `Give ${scanned.item} (${scanned.quantity ?? '—'} ${scanned.unit || ''}) to ${
        scanned.household_head || 'this household'
      }?`
    )) return

    setBusy(true)
    setNotice('')
    setError('')
    const { error: rpcError } = await supabase.rpc('release_distribution', {
      p_code: scanned.serial_number,
    })
    setBusy(false)
    if (rpcError) {
      setError(migrationError(rpcError.message))
      return
    }
    setNotice(`Released ${scanned.item} to ${scanned.household_head || 'the household'}. The record now shows as released in their aid history.`)
    setScanned(null)
    setSearch('')
    await load()
  }

  return (
    <>
      <PageBanner
        title="Release aid"
        description="Scan the QR shown in the beneficiary dashboard to see the assigned item, then confirm the hand-over. Items are assigned in Individual aid (under Batch Management)."
        icon={<Icon path={icons.qr} className="h-6 w-6" />}
        className="mb-4"
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: 'Ready to release', value: counts.ready, tone: 'text-warn-text' },
          { label: 'Released', value: counts.released, tone: 'text-donor-dark' },
          { label: 'Assigned total', value: counts.total, tone: 'text-admin-dark' },
        ].map((c) => (
          <Card key={c.label} className="p-3 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">{c.label}</div>
            <div className={`mt-1 text-xl font-extrabold sm:text-2xl ${c.tone}`}>{loading ? '…' : c.value}</div>
          </Card>
        ))}
      </div>

      {/* Scan / type a QR */}
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label className="mb-1 block text-xs font-bold text-ink">Find an aid QR</label>
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setNotice('') }}
              placeholder="Scan or type the QR code, household name, or item"
              className={inputClass}
            />
            <p className="mt-1 text-[11px] text-faint">
              Scanning is the hand-over confirmation. Typing the code works too if the camera is unavailable.
            </p>
          </div>
          <div className="pb-0.5">
            <QrScanField onDetected={lookup} />
          </div>
          <button
            type="button"
            onClick={load}
            className="mb-0.5 inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs font-bold text-admin-dark hover:bg-line-soft"
          >
            <Icon path={icons.refresh} className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {/* The aid to give — the whole point of the QR */}
        {scanned && (
          <div className="mt-4 rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/40 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-beneficiary-dark">Aid to give</p>
                <h3 className="mt-1 truncate text-lg font-extrabold text-ink">{scanned.item || 'Aid item'}</h3>
                <p className="text-sm font-bold text-beneficiary-dark">
                  {scanned.quantity ?? '—'} {scanned.unit || ''}
                </p>
              </div>
              <Badge tone={scanned.released_at ? 'neutral' : 'transit'}>
                {scanned.released_at ? 'Already released' : 'Ready to release'}
              </Badge>
            </div>

            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <Detail label="Household" value={scanned.household_head || '—'} />
              <Detail label="Barangay" value={scanned.barangay ? `Brgy. ${scanned.barangay}` : '—'} />
              <Detail label="QR code" value={scanned.serial_number || '—'} mono />
              <Detail
                label="Donation source"
                value={scanned.donation_id ? donorNames[scanned.donation_id] || 'Linked donation' : 'Not linked'}
              />
              <Detail label="Assigned" value={fmtDate(scanned.created_at)} />
              <Detail label="Contact" value={scanned.contact_primary || '—'} />
            </div>

            <div className="mt-4 flex flex-col items-center gap-3 border-t border-beneficiary-border pt-4 sm:flex-row sm:justify-between">
              <div className="text-center">
                <ClaimQr code={scanned.serial_number} size={112} compact />
                <p className="mt-1 text-[10px] text-faint">Match this with the beneficiary's screen</p>
              </div>
              <div className="text-center sm:text-right">
                {scanned.released_at ? (
                  <p className="text-xs font-semibold text-faint">
                    Released {fmtDate(scanned.released_at)}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={release}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-donor px-5 py-3 text-sm font-bold text-white transition hover:bg-donor-dark disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Icon path={icons.check} className="h-4 w-4" />
                    {busy ? 'Releasing…' : 'Give this aid & confirm release'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {notice && (
          <p className="mt-3 rounded-lg border border-beneficiary-border bg-beneficiary-light px-3 py-2 text-xs font-semibold text-beneficiary-dark">
            {notice}
          </p>
        )}
        {error && (
          <p className="mt-3 rounded-lg border border-warn-text bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => { setStatusFilter(f.value); setScanned(null) }}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                statusFilter === f.value
                  ? 'bg-admin text-white'
                  : 'bg-line-soft text-muted hover:bg-line'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* All assigned aid, so staff can also release by tapping a row */}
        {loading ? (
          <div className="mt-4 space-y-2">
            {[1, 2, 3].map((n) => <div key={n} className="h-16 animate-pulse rounded-xl bg-line-soft" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-line-soft bg-line-soft/30 p-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-faint">
              <Icon path={icons.inbox} className="h-5 w-5" />
            </span>
            <p className="text-sm font-bold text-ink">No aid here</p>
            <p className="max-w-sm text-xs text-faint">
              {statusFilter === 'ready'
                ? 'Aid assigned in Individual aid will appear here until its QR is scanned at release.'
                : 'Try another status or search term.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
              {filtered.length} aid record{filtered.length === 1 ? '' : 's'}
            </p>
            {filtered.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setScanned(row)
                  setSearch(row.serial_number || '')
                  setNotice('')
                }}
                className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-left transition ${
                  scanned?.id === row.id
                    ? 'border-admin bg-admin-light/30'
                    : 'border-line-soft hover:border-admin hover:bg-line-soft/30'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-ink">
                    {row.household_head || 'Unnamed household'}
                  </div>
                  <div className="text-[11px] text-faint">
                    <Icon path={icons.gift} className="mr-1 inline h-3 w-3 align-[-2px]" />
                    {row.item || 'Item'} · {row.quantity ?? '—'} {row.unit || ''}
                    {' · '}Brgy. {row.barangay || '—'}
                    {row.donation_id && <> · Donor: {donorNames[row.donation_id] || 'Linked donation'}</>}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-bold text-beneficiary-dark">
                    {row.serial_number || 'No code'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={row.released_at ? 'neutral' : 'transit'}>
                    {row.released_at ? 'Released' : 'Ready'}
                  </Badge>
                  <span className="text-[11px] font-semibold text-admin-dark">Select</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>
    </>
  )
}

function Detail({ label, value, mono }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">{label}</div>
      <div className={`break-words font-semibold text-ink ${mono ? 'font-mono' : ''}`}>{value}</div>
    </div>
  )
}
