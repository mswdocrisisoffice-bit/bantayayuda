import { useEffect, useMemo, useState } from 'react'
import ClaimQr from '../../components/ClaimQr.jsx'
import { supabase } from '../../lib/supabase.js'
import { getLocalUser } from '../../lib/offlineQueue.js'
import { onlyDigits, positiveWholeNumber } from '../../lib/quantity.js'
import { donorDisplayLabel } from '../../lib/donorDisplay.js'
import { makeClaimCode } from '../../lib/claimQr.js'

const MIGRATION = 'supabase/migrations/20261201_verified_assigned_aid.sql'

const UNITS = [
  'pcs', 'kg', 'g', 'L', 'mL', 'sacks', 'boxes', 'packs', 'bottles', 'cans',
  'sets', 'pairs', 'rolls', 'cartons', 'sachets', 'tubes', 'sheets', 'meters',
  'bundles', 'kits', 'dozen', 'gallons', 'PHP',
]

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
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  shield: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 19h2v2h-2z" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
}

const norm = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')

function migrationError(message) {
  return /verify_household|release_distribution|assigned_by|verification_status|function|column/i.test(String(message || ''))
    ? `One-time database setup needed. Run ${MIGRATION} in the Supabase SQL Editor, then try again.`
    : message || 'Could not save. Check your connection and try again.'
}

/** Generate a distinct, still-readable claim code for each household. */
function uniqueCode(used) {
  for (let i = 0; i < 30; i += 1) {
    const code = makeClaimCode()
    if (!used.has(code)) {
      used.add(code)
      return code
    }
  }
  const code = `${makeClaimCode()}${Math.floor(Math.random() * 10)}`
  used.add(code)
  return code
}

/**
 * Staff pick several households at once in the registry, verify them all, then
 * assign the same item + donation to each. A separate QR is created per
 * household and shows up in that household's beneficiary dashboard.
 */
export default function BulkAssignModal({ households, onClose, onChanged = () => {} }) {
  const [step, setStep] = useState('check') // 'check' | 'assign' | 'done'
  const [verifiedIds, setVerifiedIds] = useState(
    () => new Set(households.filter((h) => h.verification_status === 'verified').map((h) => h.id))
  )
  const [adminId, setAdminId] = useState(null)
  const [inventory, setInventory] = useState([])
  const [donations, setDonations] = useState([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [item, setItem] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')
  const [donationId, setDonationId] = useState('')
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      const [user, inv, don] = await Promise.all([
        getLocalUser(),
        supabase
          .from('inventory')
          .select('id, category, item, unit, quantity_on_hand')
          .gt('quantity_on_hand', 0)
          .order('category')
          .order('item'),
        supabase
          .from('donations')
          .select('id, donor_name, is_private, claim_list_visible, item, quantity, unit, created_at')
          .eq('status', 'confirmed')
          .is('archived_at', null)
          .order('created_at', { ascending: false }),
      ])
      if (!alive) return
      setAdminId(user?.id || null)
      setInventory(inv.data || [])
      setDonations(don.data || [])
      setLoadingOptions(false)
    }
    load()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const selected = inventory.find((i) => i.item === item)
  const availableDonors = useMemo(
    () => donations.filter((d) =>
      norm(d.item) === norm(item) && (!d.is_private || !!d.claim_list_visible)
    ),
    [donations, item]
  )
  const needsDonor = availableDonors.length > 0
  const giftQty = positiveWholeNumber(quantity)
  const totalQty = giftQty == null ? null : giftQty * households.length
  const overStock = selected && totalQty != null && totalQty > Number(selected.quantity_on_hand)
  const allVerified = verifiedIds.size === households.length
  const canAssign = allVerified && !!selected && giftQty != null && !overStock &&
    (!needsDonor || !!donationId) && !busy

  async function verifyAll() {
    if (busy) return
    setBusy(true)
    setError('')
    let failed = ''
    for (const h of households) {
      if (verifiedIds.has(h.id)) continue
      const { error: rpcError } = await supabase.rpc('verify_household', {
        p_household_id: h.id,
        p_verified: true,
      })
      if (rpcError) {
        failed = rpcError.message
        break
      }
    }
    setBusy(false)
    if (failed) {
      setError(migrationError(failed))
      return
    }
    setVerifiedIds(new Set(households.map((h) => h.id)))
    setStep('assign')
    onChanged?.()
  }

  async function assign(e) {
    e.preventDefault()
    if (!canAssign) return
    setBusy(true)
    setError('')

    const used = new Set()
    const rows = households.map((h) => {
      const code = uniqueCode(used)
      return {
        serial_number: code,
        household_id: h.id,
        donation_id: donationId || null,
        household_head: h.household_head,
        barangay: h.barangay,
        contact_primary: h.contact_number || h.phone || null,
        permanent_address: h.permanent_address || h.address || null,
        category: selected.category || null,
        item: selected.item,
        quantity: giftQty,
        unit: unit || selected.unit || null,
        head_last_name: h.last_name || null,
        head_first_name: h.first_name || null,
        head_middle_name: h.middle_name || null,
        family_members: h.family_members || [],
        is_4ps_beneficiary: !!h.is_4ps_beneficiary,
        date_registered: new Date().toISOString().slice(0, 10),
        assigned_by: adminId || null,
        status: 'confirmed',
      }
    })

    const { data, error: insertError } = await supabase
      .from('distributions')
      .insert(rows)
      .select('id, household_id, serial_number')

    setBusy(false)
    if (insertError) {
      setError(migrationError(insertError.message))
      return
    }
    const codes = new Map((data || []).map((r) => [r.household_id, r.serial_number]))
    setResults(households.map((h) => ({
      id: h.id,
      name: h.household_head || 'Unnamed household',
      barangay: h.barangay,
      code: codes.get(h.id) || rows.find((r) => r.household_id === h.id)?.serial_number,
    })))
    setStep('done')
    onChanged?.()
  }

  function resetAssignment() {
    setItem('')
    setQuantity('')
    setUnit('')
    setDonationId('')
    setResults([])
    setError('')
    setStep('assign')
  }

  const steps = [
    { key: 'check', label: `${households.length} households` },
    { key: 'assign', label: 'Assign item' },
    { key: 'done', label: 'QRs ready' },
  ]
  const activeIndex = steps.findIndex((s) => s.key === step)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => { if (!busy) onClose() }}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line-soft bg-white px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-ink">Bulk verify &amp; assign aid</h2>
            <p className="text-xs text-faint">
              {households.length} household{households.length === 1 ? '' : 's'} selected · one QR each
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="shrink-0 rounded-lg px-2.5 py-1 text-sm font-semibold text-faint hover:bg-line-soft hover:text-ink disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <div className="flex items-center gap-1 border-b border-line-soft bg-line-soft/30 px-4 py-2.5 sm:px-5">
          {steps.map((s, i) => (
            <div key={s.key} className="flex min-w-0 flex-1 items-center gap-1">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                i <= activeIndex ? 'bg-admin text-white' : 'bg-white text-faint'
              }`}>
                {i + 1}
              </span>
              <span className={`truncate text-[10px] font-bold ${i <= activeIndex ? 'text-admin-dark' : 'text-faint'}`}>
                {s.label}
              </span>
              {i < steps.length - 1 && <span className="mx-1 h-px flex-1 bg-line" />}
            </div>
          ))}
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {step === 'check' && (
            <>
              <div className={`rounded-xl border-2 p-3 ${allVerified ? 'border-beneficiary-border bg-beneficiary-light/50' : 'border-warn-border bg-warn-bg/50'}`}>
                <div className="flex items-center gap-2">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${allVerified ? 'bg-beneficiary-light text-beneficiary-dark' : 'bg-warn-bg text-warn-text'}`}>
                    <Icon path={icons.shield} className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-ink">
                      {allVerified ? 'All households verified' : `${households.length - verifiedIds.size} still need verification`}
                    </p>
                    <p className="text-[11px] text-muted">
                      {allVerified
                        ? 'You can assign the same item to all of them now.'
                        : 'Check the list below, then confirm. Unverified households are verified automatically before assigning.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-line-soft p-2">
                {households.map((h) => {
                  const done = verifiedIds.has(h.id)
                  return (
                    <div key={h.id} className="flex items-center justify-between gap-2 rounded-lg bg-line-soft/30 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-ink">{h.household_head || 'Unnamed household'}</div>
                        <div className="truncate text-[10px] text-faint">
                          {h.barangay ? `Brgy. ${h.barangay}` : 'No barangay'}
                          {h.contact_number ? ` · ${h.contact_number}` : ''}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        done ? 'bg-donor-light text-donor-dark' : 'bg-warn-bg text-warn-text'
                      }`}>
                        {done ? 'Verified' : 'For verification'}
                      </span>
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg px-3 py-2 text-xs font-semibold text-faint hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={allVerified ? () => setStep('assign') : verifyAll}
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-donor px-4 py-2 text-xs font-bold text-white hover:bg-donor-dark disabled:opacity-50"
                >
                  <Icon path={icons.users} className="h-3.5 w-3.5" />
                  {busy ? 'Verifying…' : allVerified ? 'Continue to assign aid' : `Verify ${households.length - verifiedIds.size} & continue`}
                </button>
              </div>
            </>
          )}

          {step === 'assign' && (
            <form onSubmit={assign} className="space-y-3">
              <div className="rounded-lg border border-beneficiary-border bg-beneficiary-light/40 px-3 py-2 text-[11px] font-semibold text-beneficiary-dark">
                The same item and quantity will be assigned to all {households.length} households. A separate QR is created for each.
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-ink">Relief item <span className="text-red-600">*</span></label>
                  <select
                    required
                    className={inputClass}
                    value={item}
                    disabled={loadingOptions}
                    onChange={(e) => {
                      const chosen = inventory.find((i) => i.item === e.target.value)
                      setItem(e.target.value)
                      setUnit(chosen?.unit || '')
                      setQuantity('')
                      setDonationId('')
                    }}
                  >
                    <option value="" disabled>
                      {loadingOptions ? 'Loading items…' : inventory.length ? 'Choose an item' : 'No items in stock right now'}
                    </option>
                    {inventory.map((i) => (
                      <option key={i.id} value={i.item}>
                        {i.category ? `${i.category} — ` : ''}{i.item} ({i.quantity_on_hand} {i.unit || ''} on hand)
                      </option>
                    ))}
                  </select>
                </div>

                {item && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-ink">
                      Donation this comes from {needsDonor && <span className="text-red-600">*</span>}
                    </label>
                    <select
                      className={inputClass}
                      value={donationId}
                      required={needsDonor}
                      onChange={(e) => setDonationId(e.target.value)}
                    >
                      <option value="" disabled>
                        {availableDonors.length ? 'Choose the donation' : 'No confirmed donation for this item — optional'}
                      </option>
                      {availableDonors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {donorDisplayLabel(d)} · {d.quantity} {d.unit || ''} ·{' '}
                          {new Date(d.created_at).toLocaleDateString()}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">
                    Quantity per household <span className="text-red-600">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    placeholder="e.g. 2"
                    className={inputClass}
                    value={quantity}
                    onChange={(e) => setQuantity(onlyDigits(e.target.value))}
                  />
                  {quantity !== '' && giftQty == null && (
                    <p className="mt-1 text-[11px] font-semibold text-admin">Whole number greater than 0 only.</p>
                  )}
                  {selected && totalQty != null && (
                    <p className={`mt-1 text-[11px] font-semibold ${overStock ? 'text-warn-text' : 'text-muted'}`}>
                      {totalQty} {unit || selected.unit || ''} total for {households.length} household{households.length === 1 ? '' : 's'}
                      {overStock ? ` — only ${selected.quantity_on_hand} on hand` : ''}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Unit</label>
                  <select className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)}>
                    {unit && !UNITS.includes(unit) && <option value={unit}>{unit}</option>}
                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
                <button
                  type="button"
                  onClick={() => setStep('check')}
                  disabled={busy}
                  className="rounded-lg px-3 py-2 text-xs font-semibold text-faint hover:text-ink disabled:opacity-50"
                >
                  ← Back to households
                </button>
                <button
                  type="submit"
                  disabled={!canAssign}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Icon path={icons.qr} className="h-3.5 w-3.5" />
                  {busy ? 'Saving…' : `Assign aid & create ${households.length} QR${households.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </form>
          )}

          {step === 'done' && (
            <div>
              <div className="rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/50 p-4 text-center">
                <p className="text-sm font-bold text-donor-dark">
                  {results.length} aid record{results.length === 1 ? '' : 's'} assigned ✓
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted">
                  Each QR now appears in that household's <span className="font-semibold">My aid &amp; QR</span> tab.
                  Ask each household to show theirs at the distribution table; staff scan it in{' '}
                  <span className="font-semibold">Release aid</span> to confirm the hand-over.
                </p>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {results.map((r) => (
                  <div key={r.id} className="rounded-xl border border-line-soft p-3 text-center">
                    <div className="truncate text-xs font-bold text-ink">{r.name}</div>
                    <div className="text-[10px] text-faint">{r.barangay ? `Brgy. ${r.barangay}` : '—'}</div>
                    <div className="mt-2 flex justify-center">
                      <ClaimQr code={r.code} size={112} compact />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={resetAssignment}
                  className="rounded-lg border border-line bg-white px-4 py-2 text-xs font-bold text-ink hover:border-admin"
                >
                  Assign another batch
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-warn-text bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
