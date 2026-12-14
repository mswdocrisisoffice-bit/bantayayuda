import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ClaimQr from '../../components/ClaimQr.jsx'
import { supabase } from '../../lib/supabase.js'
import { getLocalUser } from '../../lib/offlineQueue.js'
import { onlyDigits, positiveWholeNumber } from '../../lib/quantity.js'
import { UNITS, suggestUnit, unitMismatch } from '../../lib/units.js'
import { donorDisplayLabel } from '../../lib/donorDisplay.js'
import { makeClaimCode } from '../../lib/claimQr.js'
import { aidStatus } from '../../lib/aidStatus.js'
import {
  DEFAULT_AID_LIMIT_SETTINGS,
  aidLimitPeriodLabel,
  aidLimitState,
  loadAidLimitSettings,
} from '../../lib/aidLimits.js'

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
  shield: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 19h2v2h-2z" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
}

const norm = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')

function migrationError(message) {
  const text = String(message || '')
  if (/not verified/i.test(text)) {
    return 'This household is not verified. Verify it first, then assign aid.'
  }
  return /verify_household|release_distribution|assigned_by|verification_status|function|column/i.test(text)
    ? `One-time database setup needed. Run ${MIGRATION} in the Supabase SQL Editor, then try again.`
    : message || 'Could not save. Check your connection and try again.'
}

/**
 * Staff actions in the beneficiary registry, kept separate on purpose:
 *   mode="verify" → check the household and verify it, then close
 *   mode="assign" → choose the item, quantity and donation source for an
 *                   already verified household, then show the QR
 *
 * Verifying never assigns aid in the same action.
 */
export default function VerifyAssignModal({ household, mode = 'assign', onClose, onChanged = () => {} }) {
  const [verified, setVerified] = useState(household.verification_status === 'verified')
  const verifyOnly = mode === 'verify'
  const [step, setStep] = useState(verifyOnly || household.verification_status !== 'verified' ? 'check' : 'assign') // 'check' | 'assign' | 'done'
  const [verifiedAt, setVerifiedAt] = useState(household.verified_at || '')
  const [adminId, setAdminId] = useState(null)
  const [inventory, setInventory] = useState([])
  const [donations, setDonations] = useState([])
  const [existing, setExisting] = useState([])
  const [aidLimitSettings, setAidLimitSettings] = useState({ ...DEFAULT_AID_LIMIT_SETTINGS })
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [item, setItem] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')
  const [donationId, setDonationId] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      const [user, inv, don, aid, limitResult] = await Promise.all([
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
        supabase
          .from('distributions')
          .select('id, item, quantity, unit, serial_number, status, released_at, archived_at, created_at')
          .eq('household_id', household.id)
          .order('created_at', { ascending: false }),
        loadAidLimitSettings(),
      ])
      if (!alive) return
      setAdminId(user?.id || null)
      setInventory(inv.data || [])
      setDonations(don.data || [])
      setExisting(aid.data || [])
      setAidLimitSettings(limitResult.settings)
      setLoadingOptions(false)
    }
    load()
    return () => { alive = false }
  }, [household.id])

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const limitState = aidLimitState(household, existing, aidLimitSettings)
  const visibleExisting = existing.filter((r) => !r.archived_at)
  const selected = inventory.find((i) => i.item === item)
  const availableDonors = useMemo(
    () => donations.filter((d) =>
      norm(d.item) === norm(item) && (!d.is_private || !!d.claim_list_visible)
    ),
    [donations, item]
  )
  const needsDonor = availableDonors.length > 0
  const giftQty = positiveWholeNumber(quantity)
  const overStock = selected && giftQty != null && giftQty > Number(selected.quantity_on_hand)
  const assignUnit = unit || selected?.unit || ''
  const suggestedUnit = selected ? suggestUnit(selected.category, selected.item) : ''
  const unitWarning = Boolean(selected && assignUnit && unitMismatch(suggestedUnit, assignUnit))
  // "house" is only offered when the item itself is a house/shelter.
  const compatibleUnits = selected
    ? UNITS.filter((u) => !unitMismatch(suggestedUnit, u) && (u !== 'house' || suggestedUnit === 'house'))
    : UNITS
  const canAssign =
    household.status !== 'deceased' &&
    !!verified &&
    !!selected &&
    giftQty != null &&
    !overStock &&
    !unitWarning &&
    (!needsDonor || !!donationId) &&
    !limitState.reached &&
    !busy

  async function verify(value = true) {
    if (busy) return
    if (household.status === 'deceased') {
      setError('This household is marked deceased and cannot receive new aid. Restore it first in the registry.')
      return
    }
    if (!value && !window.confirm(`Remove verification from ${household.household_head || 'this household'}? They will not receive new aid until verified again.`)) return
    setBusy(true)
    setError('')
    const { error: rpcError } = await supabase.rpc('verify_household', {
      p_household_id: household.id,
      p_verified: value,
    })
    setBusy(false)
    if (rpcError) {
      setError(migrationError(rpcError.message))
      return
    }
    setVerified(value)
    setVerifiedAt(value ? new Date().toISOString() : '')
    onChanged?.()
    // Verifying ends here. Assigning aid is a separate action.
    if (value) onClose()
  }

  async function assign(e) {
    e.preventDefault()
    if (!canAssign) return
    setBusy(true)
    setError('')

    const claimCode = makeClaimCode()
    const { data: inserted, error: insertError } = await supabase
      .from('distributions')
      .insert({
        serial_number: claimCode,
        household_id: household.id,
        donation_id: donationId || null,
        household_head: household.household_head,
        barangay: household.barangay,
        contact_primary: household.contact_number || household.phone || null,
        permanent_address: household.permanent_address || household.address || null,
        category: selected.category || null,
        item: selected.item,
        quantity: giftQty,
        unit: unit || selected.unit || null,
        head_last_name: household.last_name || null,
        head_first_name: household.first_name || null,
        head_middle_name: household.middle_name || null,
        family_members: household.family_members || [],
        is_4ps_beneficiary: !!household.is_4ps_beneficiary,
        date_registered: new Date().toISOString().slice(0, 10),
        assigned_by: adminId || null,
        // Confirmed keeps donor views and reports working. released_at records
        // the actual hand-over when the QR is scanned in Release aid.
        status: 'confirmed',
      })
      .select('id, item, quantity, unit, serial_number, status, released_at, archived_at, created_at')
      .single()

    setBusy(false)
    if (insertError) {
      setError(migrationError(insertError.message))
      return
    }
    setExisting((rows) => [
      inserted || {
        id: claimCode,
        item: selected.item,
        quantity: giftQty,
        unit: unit || selected.unit || null,
        serial_number: claimCode,
        status: 'confirmed',
        released_at: null,
        archived_at: null,
        created_at: new Date().toISOString(),
      },
      ...rows,
    ])
    setCode(claimCode)
    setStep('done')
    onChanged?.()
  }

  function resetAssignment() {
    setItem('')
    setQuantity('')
    setUnit('')
    setDonationId('')
    setCode('')
    setError('')
    setStep('assign')
  }

  const steps = verifyOnly
    ? [{ key: 'check', label: 'Verify household' }]
    : [
        { key: 'assign', label: 'Assign item' },
        { key: 'done', label: 'QR ready' },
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
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line-soft bg-white px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-ink">
              {verifyOnly ? 'Verify household' : 'Assign aid'}
            </h2>
            <p className="truncate text-xs text-faint">
              {household.household_head || 'Unnamed household'}
              {household.barangay ? ` · Brgy. ${household.barangay}` : ''}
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

        {/* Step trail */}
        <div className="flex items-center gap-1 border-b border-line-soft bg-line-soft/30 px-4 py-2.5 sm:px-5">
          {steps.map((s, i) => (
            <div key={s.key} className="flex min-w-0 flex-1 items-center gap-1">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  i <= activeIndex ? 'bg-admin text-white' : 'bg-white text-faint'
                }`}
              >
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
          {/* ── Step 1: household check ── */}
          {step === 'check' && (
            <>
              <div className="rounded-xl border border-line-soft bg-line-soft/30 p-3">
                <div className="grid gap-2 text-xs sm:grid-cols-2">
                  <p><span className="font-semibold text-ink">Barangay:</span> {household.barangay || '—'}</p>
                  <p><span className="font-semibold text-ink">Contact:</span> {household.contact_number || '—'}</p>
                  <p><span className="font-semibold text-ink">Address:</span> {household.permanent_address || '—'}</p>
                  <p><span className="font-semibold text-ink">Members:</span> {household.household_size ?? household.family_members?.length ?? '—'}</p>
                  <p><span className="font-semibold text-ink">4Ps:</span> {household.is_4ps_beneficiary ? 'Yes' : 'No'}</p>
                  <p><span className="font-semibold text-ink">Registered:</span> {household.created_at ? new Date(household.created_at).toLocaleDateString() : '—'}</p>
                </div>
                {(household.family_members || []).length > 0 && (
                  <div className="mt-2 border-t border-line-soft pt-2">
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">Family members</p>
                    <div className="flex flex-wrap gap-1">
                      {household.family_members.map((m, i) => (
                        <span key={i} className="rounded-full bg-white px-2 py-0.5 text-[10px] text-muted">
                          {m.name}{m.relation ? ` · ${m.relation}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className={`rounded-xl border-2 p-3 ${verified ? 'border-beneficiary-border bg-beneficiary-light/60' : 'border-warn-border bg-warn-bg/50'}`}>
                <div className="flex items-center gap-2">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full ${verified ? 'bg-beneficiary-light text-beneficiary-dark' : 'bg-warn-bg text-warn-text'}`}>
                    <Icon path={icons.shield} className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-ink">
                      {verified ? 'Household verified' : 'Not verified yet'}
                    </p>
                    <p className="text-[11px] text-faint">
                      {verified
                        ? `Confirmed${verifiedAt ? ` ${new Date(verifiedAt).toLocaleString()}` : ''}. This household can receive aid.`
                        : 'Check the details above, then confirm to allow aid for this household.'}
                    </p>
                  </div>
                </div>
              </div>

              {limitState.limit != null && (
                <div
                  className={`rounded-xl border px-3 py-2.5 text-[11px] ${
                    limitState.reached
                      ? 'border-admin bg-admin-light text-admin-dark'
                      : 'border-line bg-line-soft/40 text-muted'
                  }`}
                >
                  <p className="font-bold">
                    Aid limit: {limitState.used} of {limitState.limit} used ·{' '}
                    {aidLimitPeriodLabel(limitState.period)}
                  </p>
                  <p className="mt-1 leading-relaxed">
                    {limitState.reached
                      ? 'This household has reached its aid limit, so another QR cannot be assigned yet.'
                      : `${limitState.remaining} slot${limitState.remaining === 1 ? '' : 's'} left. Each assigned QR uses one slot.`}{' '}
                    <Link to="/admin/aid-limits" className="font-bold underline">
                      Manage aid limits
                    </Link>
                  </p>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg px-3 py-2 text-xs font-semibold text-faint hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
                {verified ? (
                  <button
                    type="button"
                    onClick={() => verify(false)}
                    disabled={busy}
                    className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-muted hover:border-admin disabled:opacity-50"
                  >
                    Remove verification
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => verify(true)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-donor px-4 py-2 text-xs font-bold text-white hover:bg-donor-dark disabled:opacity-50"
                  >
                    <Icon path={icons.check} className="h-3.5 w-3.5" />
                    {busy ? 'Verifying…' : 'Confirm & verify household'}
                  </button>
                )}
              </div>
            </>
          )}

          {/* ── Step 2: item + donation ── */}
          {step === 'assign' && (
            <form onSubmit={assign} className="space-y-3">
              <div className="rounded-lg border border-beneficiary-border bg-beneficiary-light/40 px-3 py-2 text-[11px] font-semibold text-beneficiary-dark">
                Household verified. Choose what they will receive; the QR goes straight to their dashboard.
              </div>

              {limitState.limit != null && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] ${
                    limitState.reached
                      ? 'border-admin bg-admin-light text-admin-dark'
                      : 'border-line bg-line-soft/40 text-muted'
                  }`}
                >
                  <span className="font-bold">
                    {limitState.used} of {limitState.limit} aid used
                  </span>{' '}
                  · {aidLimitPeriodLabel(limitState.period)}.{' '}
                  {limitState.reached
                    ? 'Another QR cannot be assigned until the limit is raised or an unreleased aid record is archived.'
                    : `${limitState.remaining} slot${limitState.remaining === 1 ? '' : 's'} remaining for this household.`}{' '}
                  <Link to="/admin/aid-limits" className="font-bold underline">
                    Manage limits
                  </Link>
                </div>
              )}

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
                      const suggested = suggestUnit(chosen?.category, chosen?.item)
                      const stored = chosen?.unit || ''
                      setItem(e.target.value)
                      // Keep the recorded unit when it fits; otherwise use the
                      // item's suggestion (a house becomes "house", not "pcs").
                      setUnit(chosen ? (stored && !unitMismatch(suggested, stored) ? stored : suggested) : '')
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
                    Quantity {selected ? `(max ${selected.quantity_on_hand} ${selected.unit || ''})` : ''} <span className="text-red-600">*</span>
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
                  {overStock && (
                    <p className="mt-1 text-[11px] font-semibold text-warn-text">
                      Only {selected.quantity_on_hand} {selected.unit || ''} on hand.
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Unit</label>
                  <select className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)}>
                    {assignUnit && !compatibleUnits.includes(assignUnit) && <option value={assignUnit}>{assignUnit}</option>}
                    {compatibleUnits.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                  {unitWarning && (
                    <p className="mt-1 text-[11px] font-semibold text-warn-text">
                      “{assignUnit}” doesn’t match {selected.item}. Use “{suggestedUnit}”.
                    </p>
                  )}
                </div>
              </div>

              {visibleExisting.length > 0 && (
                <div className="rounded-lg border border-line-soft p-3">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">Aid already assigned</p>
                  <div className="max-h-28 space-y-1 overflow-y-auto">
                    {visibleExisting.map((r) => {
                      const st = aidStatus(r)
                      return (
                        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-ink">
                            {r.item} · {r.quantity} {r.unit || ''}
                            <span className="ml-1 font-mono text-[10px] text-faint">{r.serial_number}</span>
                          </span>
                          <span className={`shrink-0 font-bold ${st.released ? 'text-donor-dark' : 'text-warn-text'}`}>
                            {st.label}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:items-center">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg px-3 py-2 text-xs font-semibold text-faint hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canAssign}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Icon path={icons.qr} className="h-3.5 w-3.5" />
                  {busy ? 'Saving…' : limitState.reached ? 'Aid limit reached' : 'Assign aid & create QR'}
                </button>
              </div>
            </form>
          )}

          {/* ── Step 3: QR ── */}
          {step === 'done' && (
            <div className="text-center">
              <div className="rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/50 p-4">
                <p className="text-sm font-bold text-donor-dark">Aid assigned ✓</p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
                  This QR is now visible in the household's beneficiary dashboard. Ask them to show it at the
                  distribution table; staff scan it in <span className="font-semibold">Release aid</span> to confirm the hand-over.
                </p>
                <div className="mt-4 flex justify-center">
                  <ClaimQr code={code} size={156} />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={resetAssignment}
                  className="rounded-lg border border-line bg-white px-4 py-2 text-xs font-bold text-ink hover:border-admin"
                >
                  Assign another item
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
