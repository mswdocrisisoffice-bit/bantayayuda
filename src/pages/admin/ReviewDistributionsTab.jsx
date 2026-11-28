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

const STATUS_FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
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
  close: <><circle cx="12" cy="12" r="9" /><path d="M15 9l-6 6M9 9l6 6" /></>,
  inbox: <><path d="M3 13l3-8h12l3 8" /><path d="M3 13v6h18v-6h-5l-1 2h-6l-1-2z" /></>,
}

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

const toneFor = (status) =>
  status === 'confirmed' ? 'confirmed' : status === 'pending' ? 'pending' : 'neutral'

/**
 * Staff no longer type the distribution form. Beneficiaries submit their own
 * claim with a QR reference from their dashboard; staff only review and
 * approve or reject it here.
 */
export default function ReviewDistributionsTab() {
  const [rows, setRows] = useState([])
  const [donorNames, setDonorNames] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [statusFilter, setStatusFilter] = useState('pending')
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  async function load() {
    setLoading(true)
    setError('')
    const [claimsRes, donationsRes] = await Promise.all([
      supabase
        .from('distributions')
        .select('*')
        .or('status.eq.pending,serial_number.ilike.BA-%')
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('donations')
        .select('id, donor_name, is_private')
        .neq('status', 'archived'),
    ])

    if (claimsRes.error) {
      setError('Could not load claims. Check your connection and try again.')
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

  const onScan = useCallback((code) => {
    setSearch(code)
    setStatusFilter('all')
    setNotice(`Found code ${code}. Check the matching claim below.`)
  }, [])

  const counts = useMemo(() => ({
    pending: rows.filter((r) => r.status === 'pending').length,
    confirmed: rows.filter((r) => r.status === 'confirmed').length,
    rejected: rows.filter((r) => r.status === 'rejected').length,
  }), [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (statusFilter !== 'all' && (row.status || 'pending') !== statusFilter) return false
      if (!q) return true
      const typed = parseClaimCode(q) || q
      return [row.serial_number, row.household_head, row.barangay, row.item]
        .some((value) => String(value || '').toLowerCase().includes(typed.toLowerCase()))
    })
  }, [rows, search, statusFilter])

  async function decide(row, nextStatus) {
    if (busyId) return
    if (nextStatus === 'rejected' && !window.confirm(`Reject the claim ${row.serial_number || ''} from ${row.household_head || 'this household'}?`)) return

    setBusyId(row.id)
    setNotice('')
    const { error: updateError } = await supabase
      .from('distributions')
      .update({ status: nextStatus })
      .eq('id', row.id)

    setBusyId(null)
    if (updateError) {
      setError(`Could not ${nextStatus === 'confirmed' ? 'approve' : 'reject'} this claim. ${updateError.message}`)
      return
    }
    setNotice(
      nextStatus === 'confirmed'
        ? `Claim ${row.serial_number || ''} approved. It now appears in the household's aid history.`
        : `Claim ${row.serial_number || ''} was rejected.`
    )
    setActiveId(null)
    await load()
  }

  return (
    <>
      <PageBanner
        title="Review distributions"
        description="Beneficiaries submit their own claims with a QR reference. Scan or type the code, then approve or reject — no separate encoding needed."
        icon={<Icon path={icons.qr} className="h-6 w-6" />}
        className="mb-4"
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: 'Pending', value: counts.pending, tone: 'bg-warn-bg text-warn-text' },
          { label: 'Approved', value: counts.confirmed, tone: 'bg-donor-light text-donor-dark' },
          { label: 'Rejected', value: counts.rejected, tone: 'bg-line-soft text-muted' },
        ].map((c) => (
          <Card key={c.label} className="p-3 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">{c.label}</div>
            <div className={`mt-1 text-xl font-extrabold sm:text-2xl ${c.tone}`}>{loading ? '…' : c.value}</div>
          </Card>
        ))}
      </div>

      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <label className="mb-1 block text-xs font-bold text-ink">Find a claim</label>
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setNotice('') }}
              placeholder="Scan or type the claim code, name, item, or barangay"
              className={inputClass}
            />
          </div>
          <div className="pt-5">
            <QrScanField onDetected={onScan} />
          </div>
          <button
            type="button"
            onClick={load}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs font-bold text-admin-dark hover:bg-line-soft"
          >
            <Icon path={icons.refresh} className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => { setStatusFilter(f.value); setActiveId(null) }}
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

        {loading ? (
          <div className="mt-4 space-y-2">
            {[1, 2, 3].map((n) => <div key={n} className="h-16 animate-pulse rounded-xl bg-line-soft" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-line-soft bg-line-soft/30 p-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-faint">
              <Icon path={icons.inbox} className="h-5 w-5" />
            </span>
            <p className="text-sm font-bold text-ink">No claims here</p>
            <p className="max-w-sm text-xs text-faint">
              {statusFilter === 'pending'
                ? 'New claims submitted by beneficiaries will appear here for your approval.'
                : 'Try another status or search term.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
              {filtered.length} claim{filtered.length === 1 ? '' : 's'}
            </p>
            {filtered.map((row) => {
              const open = activeId === row.id
              return (
                <div key={row.id} className={`rounded-xl border ${open ? 'border-admin' : 'border-line-soft'}`}>
                  <button
                    type="button"
                    onClick={() => setActiveId(open ? null : row.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-ink">
                        {row.household_head || 'Unnamed household'}
                      </div>
                      <div className="text-[11px] text-faint">
                        {row.item || 'Item'} · {row.quantity ?? '—'} {row.unit || ''}
                        {' · '}Brgy. {row.barangay || '—'}
                        {row.donation_id && (
                          <> · Donor: {donorNames[row.donation_id] || 'Linked donation'}</>
                        )}
                        {' · '}{fmtDate(row.created_at)}
                      </div>
                      <div className="mt-1 font-mono text-[10px] font-bold text-beneficiary-dark">
                        {row.serial_number || 'No code'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge tone={toneFor(row.status)}>{row.status || 'pending'}</Badge>
                      <span className="text-[11px] font-semibold text-admin-dark">{open ? 'Close' : 'Review'}</span>
                    </div>
                  </button>

                  {open && (
                    <div className="border-t border-line-soft p-4 sm:p-5">
                      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                        <div className="grid gap-3 text-xs sm:grid-cols-2">
                          <Detail label="Claim code" value={row.serial_number || '—'} mono />
                          <Detail label="Barangay" value={row.barangay ? `Brgy. ${row.barangay}` : '—'} />
                          <Detail label="Item" value={row.item || '—'} />
                          <Detail label="Quantity" value={`${row.quantity ?? '—'} ${row.unit || ''}`.trim()} />
                          <Detail
                            label="Donor"
                            value={row.donation_id ? donorNames[row.donation_id] || 'Linked donation' : 'Not linked'}
                          />
                          <Detail label="Contact" value={row.contact_primary || '—'} />
                          <Detail label="Submitted" value={fmtDate(row.created_at)} />
                          <Detail label="Address" value={row.permanent_address || '—'} />
                          <Detail label="Family members" value={row.family_members?.length ?? '—'} />
                        </div>
                        <div className="rounded-xl border border-line-soft bg-line-soft/30 p-3 text-center">
                          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-faint">
                            Claims QR
                          </p>
                          <ClaimQr code={row.serial_number} size={112} />
                        </div>
                      </div>

                      {(row.status || 'pending') === 'pending' ? (
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-line-soft pt-4">
                          <button
                            type="button"
                            disabled={!!busyId}
                            onClick={() => decide(row, 'confirmed')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-donor px-5 py-2.5 text-xs font-bold text-white transition hover:bg-donor-dark disabled:opacity-50"
                          >
                            <Icon path={icons.check} className="h-4 w-4" />
                            {busyId === row.id ? 'Saving…' : 'Approve claim'}
                          </button>
                          <button
                            type="button"
                            disabled={!!busyId}
                            onClick={() => decide(row, 'rejected')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-admin bg-white px-5 py-2.5 text-xs font-bold text-admin-dark transition hover:bg-admin-light disabled:opacity-50"
                          >
                            <Icon path={icons.close} className="h-4 w-4" />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <p className="mt-4 border-t border-line-soft pt-4 text-xs text-faint">
                          This claim was already {row.status}. To change a confirmed record, use Reports → Edit or Archive.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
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
