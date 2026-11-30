import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import ClaimQr from '../../components/ClaimQr.jsx'
import { supabase } from '../../lib/supabase.js'
import { donorDisplayLabel } from '../../lib/donorDisplay.js'
import BatchFormModal from './BatchFormModal.jsx'

const MIGRATION = 'supabase/migrations/20261202_batch_management.sql'
const STATUSES = ['pending', 'ongoing', 'completed']

const tone = {
  pending: 'bg-warn-bg text-warn-text border-warn-border',
  ongoing: 'bg-admin-light text-admin-dark border-admin/30',
  completed: 'bg-donor-light text-donor-dark border-donor/30',
}

const chip =
  'shrink-0 whitespace-nowrap rounded-full border-2 px-3 py-1.5 text-[11px] font-bold transition'

function fmtDate(value) {
  if (!value) return 'No date set'
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

function groupBy(rows, key) {
  return (rows || []).reduce((acc, row) => {
    const id = row[key]
    if (!acc[id]) acc[id] = []
    acc[id].push(row)
    return acc
  }, {})
}

export default function BatchManagementTab({ embedded = false }) {
  const [batches, setBatches] = useState([])
  const [donations, setDonations] = useState([])
  const [households, setHouseholds] = useState([])
  const [distributions, setDistributions] = useState([])
  const [batchLinks, setBatchLinks] = useState({ donations: [], beneficiaries: [] })
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [expandedId, setExpandedId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  async function load(showSpinner = false) {
    if (showSpinner) setLoading(true)
    setError('')
    const [batchRes, bdRes, bbRes, distRes] = await Promise.all([
      supabase.from('batches').select('*').order('created_at', { ascending: false }),
      supabase.from('batch_donations').select('batch_id, donation_id, quantity_per_household'),
      supabase.from('batch_beneficiaries').select('batch_id, household_id, distribution_id, status'),
      supabase
        .from('distributions')
        .select('id, batch_id, household_id, serial_number, item, quantity, unit, status, released_at, household_head')
        .not('batch_id', 'is', null),
    ])

    if (batchRes.error || bdRes.error || bbRes.error || distRes.error) {
      const message = batchRes.error?.message || bdRes.error?.message || bbRes.error?.message || distRes.error?.message
      setError(/relation .*batch|column .*batch_id/i.test(String(message || ''))
        ? `One-time database setup needed. Run ${MIGRATION} in the Supabase SQL Editor.`
        : message || 'Could not load batches.')
      setLoading(false)
      return
    }

    const bdRows = bdRes.data || []
    const bbRows = bbRes.data || []
    const donationIds = [...new Set(bdRows.map((r) => r.donation_id))]
    const householdIds = [...new Set(bbRows.map((r) => r.household_id))]

    const [donRes, hhRes] = await Promise.all([
      donationIds.length
        ? supabase
            .from('donations')
            .select('id, donor_name, is_private, claim_list_visible, item, category, unit, quantity, created_at')
            .in('id', donationIds)
        : Promise.resolve({ data: [] }),
      householdIds.length
        ? supabase
            .from('beneficiaries')
            .select('id, household_head, barangay, contact_number, verification_status')
            .in('id', householdIds)
        : Promise.resolve({ data: [] }),
    ])

    setBatches(batchRes.data || [])
    setDonations(donRes.data || [])
    setHouseholds(hhRes.data || [])
    setDistributions(distRes.data || [])
    setBatchLinks({ donations: bdRows, beneficiaries: bbRows })
    setLoading(false)
  }

  useEffect(() => { load(true) }, [])

  const donationByBatch = useMemo(() => groupBy(batchLinks.donations, 'batch_id'), [batchLinks.donations])
  const householdByBatch = useMemo(() => groupBy(batchLinks.beneficiaries, 'batch_id'), [batchLinks.beneficiaries])
  const distByBatch = useMemo(() => groupBy(distributions, 'batch_id'), [distributions])

  const counts = {
    all: batches.length,
    pending: batches.filter((b) => b.status === 'pending').length,
    ongoing: batches.filter((b) => b.status === 'ongoing').length,
    completed: batches.filter((b) => b.status === 'completed').length,
  }
  const served = new Set(householdByBatchAll()).size
  function householdByBatchAll() {
    return batchLinks.beneficiaries.map((r) => r.household_id)
  }
  const releasedCount = distributions.filter((d) => d.released_at).length

  const shown = batches.filter((b) => filter === 'all' || b.status === filter)

  async function setStatus(batch, status) {
    if (busyId || batch.status === status) return
    setBusyId(batch.id)
    setError('')
    const { error: updateError } = await supabase
      .from('batches')
      .update({
        status,
        completed_at: status === 'completed' ? new Date().toISOString() : null,
      })
      .eq('id', batch.id)
    setBusyId(null)
    if (updateError) {
      setError(updateError.message || 'Could not update the batch status.')
      return
    }
    setNotice(`Batch ${batch.batch_number} is now ${status}.`)
    load()
  }

  return (
    <>
      {!embedded && (
        <PageBanner
          title="Batch Management"
          description="Plan a distribution event: choose donations and eligible households, set the date and barangay, then track release."
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
              <path d="M3 7h18v4H3z" /><path d="M5 11v9h14v-9" /><path d="M12 11v9" /><path d="M12 7V4" /><path d="M9 7c0-2 1.5-3 3-3s3 1 3 3" />
            </svg>
          }
          className="mb-4"
        />
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-faint">
          Connected to Donations, Inventory and the Individual aid registry — the same donation or household cannot be planned twice while a batch is active.
        </p>
        <button type="button" onClick={() => { setNotice(''); setShowForm(true) }}
          className="rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark">
          + New batch
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-warn-bg px-4 py-2.5 text-xs font-semibold text-warn-text">{error}</div>
      )}
      {notice && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-beneficiary-dark bg-beneficiary-light px-4 py-2.5 text-xs font-semibold text-beneficiary-dark">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'Batches', value: counts.all },
          { label: 'Pending', value: counts.pending },
          { label: 'Ongoing', value: counts.ongoing },
          { label: 'Completed', value: counts.completed },
        ].map((s) => (
          <Card key={s.label} className="p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">{s.label}</div>
            <div className="mt-1 text-xl font-extrabold text-ink">{loading ? '…' : s.value}</div>
          </Card>
        ))}
      </div>

      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {['all', ...STATUSES].map((key) => (
          <button key={key} type="button" onClick={() => setFilter(key)}
            className={`${chip} ${filter === key ? 'border-admin bg-admin text-white' : 'border-line-soft bg-white text-muted hover:border-admin hover:text-admin-dark'}`}>
            {key === 'all' ? 'All' : key[0].toUpperCase() + key.slice(1)} · {counts[key]}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-xs text-faint">Loading batches…</p>
      ) : shown.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-bold text-ink">No batches yet</p>
          <p className="mt-1 text-xs text-faint">Tap New batch to select donations and households for a distribution event.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {shown.map((b) => {
            const bDonations = donationByBatch[b.id] || []
            const bHouseholds = householdByBatch[b.id] || []
            const bDists = distByBatch[b.id] || []
            const released = bDists.filter((d) => d.released_at).length
            const expanded = expandedId === b.id
            return (
              <Card key={b.id} className="overflow-hidden">
                <button type="button" onClick={() => setExpandedId(expanded ? null : b.id)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left hover:bg-line-soft/20">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-admin-dark">{b.batch_number}</span>
                      <span className={`rounded-full border-2 px-2 py-0.5 text-[10px] font-bold uppercase ${tone[b.status] || tone.pending}`}>
                        {b.status}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-bold text-ink">{b.name}</p>
                    <p className="text-[11px] text-faint">
                      {fmtDate(b.distribution_date)} · {b.barangay ? `Brgy. ${b.barangay}` : 'All barangays'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-xs font-bold text-ink">{bHouseholds.length} household{bHouseholds.length === 1 ? '' : 's'}</div>
                    <div className="text-[10px] text-faint">{released}/{bDists.length} released</div>
                    <div className="mt-1 text-[10px] text-faint">{expanded ? 'Close ▲' : 'Details ▼'}</div>
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-line-soft p-4">
                    <div className="mb-3 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-bold text-muted">Set status:</span>
                      {STATUSES.map((s) => (
                        <button key={s} type="button" disabled={busyId === b.id || b.status === s}
                          onClick={() => setStatus(b, s)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-40 ${
                            b.status === s ? 'border-admin bg-admin text-white' : 'border-line bg-white text-ink hover:border-admin'
                          }`}>
                          {s[0].toUpperCase() + s.slice(1)}
                        </button>
                      ))}
                      <Link to="/admin/distribution" className="ml-auto text-[11px] font-bold text-admin-dark hover:underline">
                        Open Release aid →
                      </Link>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      <div>
                        <h3 className="mb-1 text-xs font-bold text-ink">Donations in this batch</h3>
                        {bDonations.length === 0 ? (
                          <p className="text-xs text-faint">No donations linked.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {bDonations.map((link) => {
                              const d = donations.find((x) => x.id === link.donation_id)
                              return (
                                <div key={link.id} className="rounded-lg bg-line-soft/30 px-3 py-2 text-xs">
                                  <span className="font-bold text-ink">{d?.item || 'Unknown item'}</span>
                                  <span className="text-faint"> · {link.quantity_per_household} {d?.unit || ''} each</span>
                                  <div className="text-[10px] text-faint">
                                    {d ? `${donorDisplayLabel(d)} · ${d.quantity} ${d.unit || ''} recorded` : 'Donation record unavailable'}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>

                      <div>
                        <h3 className="mb-1 text-xs font-bold text-ink">Households &amp; QR codes</h3>
                        {bHouseholds.length === 0 ? (
                          <p className="text-xs text-faint">No households linked.</p>
                        ) : (
                          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                            {bHouseholds.map((link) => {
                              const h = households.find((x) => x.id === link.household_id)
                              const qrs = bDists.filter((d) => d.household_id === link.household_id)
                              return (
                                <div key={link.id} className="rounded-xl border border-line-soft p-3">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-bold text-ink">{h?.household_head || 'Unnamed household'}</p>
                                      <p className="text-[10px] text-faint">{h?.barangay ? `Brgy. ${h.barangay}` : 'No barangay'}</p>
                                    </div>
                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      qrs.length > 0 && qrs.every((q) => q.released_at)
                                        ? 'bg-donor-light text-donor-dark' : 'bg-warn-bg text-warn-text'
                                    }`}>
                                      {qrs.length > 0 && qrs.every((q) => q.released_at) ? 'Released' : 'For release'}
                                    </span>
                                  </div>
                                  <div className="mt-2 flex flex-wrap gap-3">
                                    {qrs.map((q) => (
                                      <div key={q.id} className="text-center">
                                        <ClaimQr code={q.serial_number} size={92} compact />
                                        <div className="mt-1 text-[10px] font-semibold text-ink">
                                          {q.item} × {q.quantity} {q.unit || ''}
                                        </div>
                                        <div className={`text-[9px] ${q.released_at ? 'font-bold text-donor-dark' : 'text-faint'}`}>
                                          {q.released_at ? `Released ${new Date(q.released_at).toLocaleDateString()}` : q.serial_number}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Card className="mt-4 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-beneficiary-light text-beneficiary-dark">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" />
              </svg>
            </span>
            Batch aid at a glance
          </div>
          <Link to="/admin/distribution" className="text-[11px] font-bold text-admin-dark hover:underline">
            Open Release aid →
          </Link>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">Households in batches</div>
            <div className="mt-1 text-xs font-semibold text-ink">
              {served} household{served === 1 ? '' : 's'} planned in total. A household counted once even if it appears in more than one batch.
            </div>
          </div>
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">QRs handed over</div>
            <div className="mt-1 text-xs font-semibold text-ink">
              {releasedCount} of {distributions.length} batch QR{distributions.length === 1 ? '' : 's'} scanned in Release aid.
            </div>
          </div>
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">Inventory</div>
            <div className="mt-1 text-xs font-semibold text-ink">
              Creating a batch does <span className="font-bold text-admin-dark">not</span> deduct stock. Stock changes only when a confirmed donation is recorded, corrected, or archived.
            </div>
          </div>
          <div className="rounded-lg border border-line bg-white px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">Next step</div>
            <div className="mt-1 text-xs font-semibold text-ink">
              Open <span className="font-bold text-admin-dark">Release aid</span> and scan each household’s QR to record the actual hand-over.
            </div>
          </div>
        </div>
      </Card>

      {showForm && (
        <BatchFormModal
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false)
            setNotice('Batch created. QRs now appear in each household’s My aid & QR tab.')
            load(true)
          }}
        />
      )}
    </>
  )
}
