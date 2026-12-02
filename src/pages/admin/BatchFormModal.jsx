import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase.js'
import { getLocalUser } from '../../lib/offlineQueue.js'
import { donorDisplayLabel } from '../../lib/donorDisplay.js'
import { onlyDigits, positiveWholeNumber } from '../../lib/quantity.js'
import { makeClaimCode } from '../../lib/claimQr.js'
import {
  DEFAULT_AID_LIMIT_SETTINGS,
  aidLimitPeriodLabel,
  aidLimitState,
  loadAidLimitSettings,
} from '../../lib/aidLimits.js'

const MIGRATION = 'supabase/migrations/20261202_batch_management.sql'
const LIMIT_MIGRATION = 'supabase/migrations/20261204_beneficiary_aid_limits.sql'

const BARANGAYS = [
  'Alae', 'Damilag', 'Dahilayan', 'Dicklum', 'Guilang-guilang', 'Kalugmanan',
  'Lindaban', 'Lingion', 'Lunocan', 'Maluko', 'Mambatangan', 'Mampayag',
  'Minsuro', 'San Miguel', 'Sankanan', 'Santiago', 'Sinaad', 'Tankulan',
  'Ticala', 'Mantibugao', 'Agusan Canyon', 'Sampiano',
]

const STATUSES = ['pending', 'ongoing', 'completed']
const inputClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-xs text-ink outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/15'

const norm = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')

const displayName = (h) =>
  h?.household_head ||
  [h?.first_name, h?.last_name].filter(Boolean).join(' ') ||
  'Unnamed household'

function loadErrorMessage(message) {
  const text = String(message || '')
  if (/batches|batch_|batch_id|verification_status|permission denied|is_admin/i.test(text)) {
    return `Database setup is missing. Run 20261201_verified_assigned_aid.sql and ${MIGRATION} in the Supabase SQL Editor, then try again. (${text})`
  }
  return `Could not load donations or households: ${text}`
}

function migrationError(message) {
  return /relation .*batches|relation .*batch_|column .*batch_id|function is_admin|verify_household|permission denied/i.test(String(message || ''))
    ? `Database setup is missing. Run ${MIGRATION} in the Supabase SQL Editor, then try again.`
    : message || 'Could not save the batch. Check your connection and try again.'
}

/** Distinct readable claim codes, matching the helper used by the registry. */
function uniqueCode(used) {
  for (let i = 0; i < 40; i += 1) {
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

function suggestedNumber() {
  return `BATCH-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`
}

/**
 * Create a distribution event: pick confirmed donations, verified households
 * with no unreleased aid, a date and barangay, then create the QR-bearing aid
 * records. Duplicate checks are also enforced by the database.
 */
export default function BatchFormModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    batchNumber: suggestedNumber(),
    barangay: '',
    date: new Date().toISOString().slice(0, 10),
    status: 'pending',
    notes: '',
  })
  const [donations, setDonations] = useState([])
  const [households, setHouseholds] = useState([])
  const [inventory, setInventory] = useState([])
  const [aidLimitSettings, setAidLimitSettings] = useState({ ...DEFAULT_AID_LIMIT_SETTINGS })
  const [limitSetupNeeded, setLimitSetupNeeded] = useState(false)
  const [selectedDonations, setSelectedDonations] = useState(() => new Set())
  const [quantities, setQuantities] = useState({})
  /* Donations in "split total" mode divide one typed amount across all chosen
     households instead of asking for a per-household amount. */
  const [totalMode, setTotalMode] = useState(() => new Set())
  const [selectedHouseholds, setSelectedHouseholds] = useState(() => new Set())
  const [search, setSearch] = useState('')
  const [householdBarangay, setHouseholdBarangay] = useState('')
  const [adminId, setAdminId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      const [user, donRes, hhRes, invRes, batchesRes, bdRes, bbRes, distRes, limitResult] = await Promise.all([
        getLocalUser(),
        supabase
          .from('donations')
          .select('id, donor_name, is_private, claim_list_visible, item, category, unit, quantity, created_at')
          .eq('status', 'confirmed')
          .is('archived_at', null)
          .order('created_at', { ascending: false }),
        supabase
          .from('beneficiaries')
          .select('id, household_head, last_name, first_name, middle_name, barangay, household_size, contact_number, permanent_address, address, phone, family_members, is_4ps_beneficiary, verification_status, status, aid_limit_override')
          .neq('status', 'archived')
          .neq('status', 'deceased')
          .order('household_head'),
        supabase.from('inventory').select('item, quantity_on_hand, unit'),
        supabase.from('batches').select('id, status').neq('status', 'completed'),
        supabase.from('batch_donations').select('donation_id, batch_id'),
        supabase.from('batch_beneficiaries').select('household_id, batch_id'),
        supabase
          .from('distributions')
          .select('id, household_id, serial_number, item, quantity, unit, donation_id, batch_id, status, released_at, archived_at, created_at')
          .eq('status', 'confirmed')
          .is('archived_at', null),
        loadAidLimitSettings(),
      ])
      if (!alive) return

      let householdRows = hhRes.data || []
      let householdError = hhRes.error
      let limitsMissing = !!limitResult.error
      if (householdError && /aid_limit_override/i.test(householdError.message || '')) {
        // Keep Batch Management usable before the aid-limit migration is run.
        const retry = await supabase
          .from('beneficiaries')
          .select('id, household_head, last_name, first_name, middle_name, barangay, household_size, contact_number, permanent_address, address, phone, family_members, is_4ps_beneficiary, verification_status, status')
          .neq('status', 'archived')
          .neq('status', 'deceased')
          .order('household_head')
        if (!alive) return
        householdRows = retry.data || []
        householdError = retry.error
        limitsMissing = true
      }

      const failed = [
        donRes.error, householdError, invRes.error, batchesRes.error,
        bdRes.error, bbRes.error, distRes.error,
      ].find(Boolean)
      if (failed) {
        setError(loadErrorMessage(failed.message))
        setLoading(false)
        return
      }

      const activeBatches = new Set((batchesRes.data || []).map((b) => b.id))
      const usedDonations = new Set(
        (bdRes.data || [])
          .filter((r) => activeBatches.has(r.batch_id))
          .map((r) => r.donation_id)
      )
      const usedHouseholds = new Set(
        (bbRes.data || [])
          .filter((r) => activeBatches.has(r.batch_id))
          .map((r) => r.household_id)
      )
      const aidByHousehold = (distRes.data || []).reduce((acc, d) => {
        if (!d.household_id) return acc
        if (!acc[d.household_id]) acc[d.household_id] = []
        acc[d.household_id].push(d)
        return acc
      }, {})

      setAdminId(user?.id || null)
      setDonations((donRes.data || []).filter((d) => !usedDonations.has(d.id)))
      // Registered accounts stay visible even when still unverified. Mark the
      // ones that cannot be planned so staff can see why instead of guessing.
      setHouseholds(
        householdRows.map((h) => ({
          ...h,
          unavailableReason: usedHouseholds.has(h.id) ? 'In another active batch' : '',
          existingQrs: (aidByHousehold[h.id] || []).filter((d) => !d.released_at),
          usageRows: aidByHousehold[h.id] || [],
        }))
      )
      setInventory(invRes.data || [])
      setAidLimitSettings(limitResult.settings)
      setLimitSetupNeeded(limitsMissing)
      setLoading(false)
    }
    load()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saving, onClose])

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    // Picking a barangay at the top narrows the household list to that barangay.
    if (field === 'barangay') setHouseholdBarangay(value)
  }

  const barangayOptions = useMemo(
    () => [...new Set([...BARANGAYS, ...households.map((h) => h.barangay).filter(Boolean)])],
    [households]
  )

  const filteredHouseholds = useMemo(() => {
    const term = norm(search)
    const barangay = norm(householdBarangay)
    return households.filter((h) => {
      if (barangay && norm(h.barangay) !== barangay) return false
      if (!term) return true
      return norm(displayName(h)).includes(term) || norm(h.barangay).includes(term)
    })
  }, [households, search, householdBarangay])

  const limitFor = (h) => aidLimitState(h, h.usageRows || [], aidLimitSettings)
  const selectableShown = filteredHouseholds.filter(
    (h) => !h.unavailableReason && !limitFor(h).reached
  )
  const unverifiedShown = selectableShown.filter((h) => h.verification_status !== 'verified')

  const pickedDonations = donations.filter((d) => selectedDonations.has(d.id))
  const householdCount = selectedHouseholds.size
  const qrCount = pickedDonations.length * householdCount

  function stockFor(item) {
    const found = inventory.find((i) => norm(i.item) === norm(item))
    return found ? Number(found.quantity_on_hand) || 0 : 0
  }

  /* Returns what each household actually gets. In split mode this is derived,
     so changing the household count updates every share immediately
     (e.g. a typed 5000 with 5 households becomes 1000 each). */
  function splitInfo(d) {
    const entered = positiveWholeNumber(quantities[d.id])
    if (entered == null) return { entered: null, perHousehold: null, remainder: 0 }
    if (!totalMode.has(d.id)) return { entered, perHousehold: entered, remainder: 0 }
    if (householdCount === 0) return { entered, perHousehold: null, remainder: entered }
    const perHousehold = Math.floor(entered / householdCount)
    return {
      entered,
      perHousehold: perHousehold > 0 ? perHousehold : null,
      remainder: entered - perHousehold * householdCount,
    }
  }

  function switchMode(id, toTotal) {
    if (totalMode.has(id) === toTotal) return
    setQuantities((q) => {
      const value = positiveWholeNumber(q[id])
      if (value == null || householdCount === 0) return toTotal ? { ...q, [id]: '' } : q
      const converted = toTotal
        ? value * householdCount
        : Math.max(1, Math.floor(value / householdCount))
      return { ...q, [id]: String(converted) }
    })
    setTotalMode((prev) => {
      const next = new Set(prev)
      if (toTotal) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function toggleDonation(id) {
    const adding = !selectedDonations.has(id)
    setSelectedDonations((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    if (adding) setQuantities((q) => ({ ...q, [id]: q[id] || '1' }))
  }

  function toggleHousehold(id) {
    setSelectedHouseholds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllShown() {
    const ids = selectableShown.map((h) => h.id)
    const allShown = ids.length > 0 && ids.every((id) => selectedHouseholds.has(id))
    setSelectedHouseholds((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => (allShown ? next.delete(id) : next.add(id)))
      return next
    })
  }

  const quantityProblems = pickedDonations.map((d) => {
    const { entered, perHousehold, remainder } = splitInfo(d)
    const splitMode = totalMode.has(d.id)
    const total = perHousehold == null ? null : perHousehold * householdCount
    const planned = splitMode ? entered : total
    const donationQty = positiveWholeNumber(d.quantity)
    const stock = stockFor(d.item)
    return {
      donation: d,
      perHousehold,
      total,
      remainder,
      splitMode,
      overDonation: planned != null && donationQty != null && planned > donationQty,
      overStock: planned != null && planned > stock,
    }
  })
  const hasQuantityProblem = quantityProblems.some(
    (p) => p.perHousehold == null || p.overDonation || p.overStock
  )

  /* Existing unreleased QRs are reused by item, so only the leftovers create
     new aid records. This mirrors the save loop below. */
  function projectedNewForHousehold(h) {
    const existing = [...(h.existingQrs || [])]
    let newCount = 0
    for (const p of quantityProblems) {
      const d = p.donation
      const match = existing.findIndex(
        (q) =>
          norm(q.item) === norm(d.item) &&
          (!q.donation_id || !d.id || q.donation_id === d.id)
      )
      if (match >= 0) existing.splice(match, 1)
      else newCount += 1
    }
    return newCount
  }

  const limitProblems = households
    .filter((h) => selectedHouseholds.has(h.id))
    .map((h) => {
      const state = limitFor(h)
      const adds = projectedNewForHousehold(h)
      return { household: h, state, adds, projected: state.used + adds }
    })
    .filter((p) => p.state.limit != null && p.projected > p.state.limit)

  async function save(e) {
    e.preventDefault()
    setError('')
    if (pickedDonations.length === 0 || householdCount === 0) {
      setError('Choose at least one donation and one household.')
      return
    }
    if (hasQuantityProblem) {
      setError('Check the quantities — use whole numbers, keep the planned total within the donation and stock on hand, and make sure a split total is at least the number of households.')
      return
    }
    if (limitProblems.length > 0) {
      const names = limitProblems
        .map((p) => `${displayName(p.household)} (${p.projected} of ${p.state.limit})`)
        .join(', ')
      setError(
        `Aid limit would be exceeded for ${names}. Remove some items or households, archive an unreleased QR, or raise the limit in Aid limits.`
      )
      return
    }

    setSaving(true)
    let batchId = null
    const reusedIds = new Set()
    try {
      const { data: batch, error: batchError } = await supabase
        .from('batches')
        .insert({
          name: form.name.trim(),
          batch_number: form.batchNumber.trim(),
          barangay: form.barangay,
          distribution_date: form.date || null,
          status: form.status,
          notes: form.notes.trim() || null,
          created_by: adminId,
        })
        .select()
        .single()
      if (batchError) throw batchError
      batchId = batch.id

      const { error: linkDonationsError } = await supabase
        .from('batch_donations')
        .insert(
          quantityProblems.map((p) => ({
            batch_id: batch.id,
            donation_id: p.donation.id,
            quantity_per_household: p.perHousehold,
          }))
        )
      if (linkDonationsError) throw linkDonationsError

      const chosenHouseholds = households.filter((h) => selectedHouseholds.has(h.id))

      // Newly registered accounts are still unverified. Selecting one in a
      // batch verifies it, matching the old bulk-assignment behaviour.
      const unverifiedIds = chosenHouseholds
        .filter((h) => h.verification_status !== 'verified')
        .map((h) => h.id)
      for (const householdId of unverifiedIds) {
        const { error: verifyError } = await supabase.rpc('verify_household', {
          p_household_id: householdId,
          p_verified: true,
        })
        if (verifyError) throw verifyError
      }

      // Reuse existing unreleased QRs instead of handing a household two QR
      // codes. Move them into this batch first so the database guard sees them
      // as part of the plan rather than aid outside it.
      const usedCodes = new Set(
        chosenHouseholds.flatMap((h) => (h.existingQrs || []).map((q) => q.serial_number))
      )
      const firstByHousehold = new Map()
      const rows = []
      for (const h of chosenHouseholds) {
        const existing = [...(h.existingQrs || [])]
        for (const q of existing) {
          const { error: linkError } = await supabase
            .from('distributions')
            .update({ batch_id: batch.id })
            .eq('id', q.id)
          if (linkError) throw linkError
          reusedIds.add(q.id)
          if (!firstByHousehold.has(h.id)) firstByHousehold.set(h.id, q.id)
        }
        for (const p of quantityProblems) {
          const d = p.donation
          const match = existing.findIndex(
            (q) =>
              norm(q.item) === norm(d.item) &&
              (!q.donation_id || !d.id || q.donation_id === d.id)
          )
          if (match >= 0) {
            existing.splice(match, 1)
            continue
          }
          const code = uniqueCode(usedCodes)
          rows.push({
            batch_id: batch.id,
            serial_number: code,
            household_id: h.id,
            donation_id: d.id,
            household_head: displayName(h),
            barangay: h.barangay,
            contact_primary: h.contact_number || h.phone || null,
            permanent_address: h.permanent_address || h.address || null,
            category: d.category || null,
            item: d.item,
            quantity: p.perHousehold,
            unit: d.unit || null,
            head_last_name: h.last_name || null,
            head_first_name: h.first_name || null,
            head_middle_name: h.middle_name || null,
            family_members: h.family_members || [],
            is_4ps_beneficiary: !!h.is_4ps_beneficiary,
            date_registered: new Date().toISOString().slice(0, 10),
            assigned_by: adminId,
            status: 'confirmed',
          })
        }
      }

      let newDistributions = []
      if (rows.length) {
        const { data: inserted, error: distError } = await supabase
          .from('distributions')
          .insert(rows)
          .select('id, household_id')
        if (distError) throw distError
        newDistributions = inserted || []
      }
      for (const r of newDistributions) {
        if (!firstByHousehold.has(r.household_id)) firstByHousehold.set(r.household_id, r.id)
      }

      const { error: linkHouseholdsError } = await supabase
        .from('batch_beneficiaries')
        .insert(chosenHouseholds.map((h) => ({
          batch_id: batch.id,
          household_id: h.id,
          distribution_id: firstByHousehold.get(h.id) || null,
          status: firstByHousehold.has(h.id) ? 'assigned' : 'pending',
        })))
      if (linkHouseholdsError) throw linkHouseholdsError

      setSaving(false)
      onCreated?.(batch)
    } catch (err) {
      // Undo the batch so a half-finished save never blocks those records.
      // Reused QRs existed before this batch, so detach rather than delete.
      if (batchId) {
        if (reusedIds.size) {
          await supabase
            .from('distributions')
            .update({ batch_id: null })
            .in('id', [...reusedIds])
        }
        await supabase.from('distributions').delete().eq('batch_id', batchId)
        await supabase.from('batches').delete().eq('id', batchId)
      }
      setSaving(false)
      setError(migrationError(err?.message))
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => { if (!saving) onClose() }}
    >
      <div
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line-soft bg-white px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-base font-bold text-ink">New batch</h2>
            <p className="text-xs text-faint">Plan one distribution event and create its QR records.</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close"
            className="shrink-0 rounded-lg px-2.5 py-1 text-sm font-semibold text-faint hover:bg-line-soft hover:text-ink disabled:opacity-50">
            ✕
          </button>
        </div>

        <form onSubmit={save} className="space-y-4 p-4 sm:p-5">
          {error && (
            <p role="alert" className="rounded-lg border border-warn-text bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">
              {error}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-ink">Batch name <span className="text-red-600">*</span></label>
              <input required className={inputClass} placeholder="e.g. August foodpack distribution"
                value={form.name} onChange={(e) => update('name', e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Batch number <span className="text-red-600">*</span></label>
              <input required className={inputClass} value={form.batchNumber}
                onChange={(e) => update('batchNumber', e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Distribution date</label>
              <input type="date" className={inputClass} value={form.date}
                onChange={(e) => update('date', e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Barangay</label>
              <select className={inputClass} value={form.barangay} onChange={(e) => update('barangay', e.target.value)}>
                <option value="">All barangays</option>
                {barangayOptions.map((b) => <option key={b} value={b}>Brgy. {b}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Status</label>
              <select className={inputClass} value={form.status} onChange={(e) => update('status', e.target.value)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-ink">Notes (optional)</label>
              <input className={inputClass} placeholder="e.g. pickup at the barangay hall"
                value={form.notes} onChange={(e) => update('notes', e.target.value)} />
            </div>
          </div>

          <section className="rounded-xl border border-line-soft p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-ink">Select donations ({selectedDonations.size})</p>
                <p className="text-[11px] text-faint">
                  Only confirmed donations not already in an active batch. Choose <span className="font-bold text-admin-dark">Qty / household</span>, or <span className="font-bold text-admin-dark">Split total</span> to divide one amount equally (e.g. 5000 ÷ 5 = 1000 each).
                </p>
              </div>
            </div>
            {loading ? (
              <p className="text-xs text-faint">Loading donations…</p>
            ) : donations.length === 0 ? (
              <p className="text-xs text-faint">No available confirmed donations.</p>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto">
                {donations.map((d) => {
                  const checked = selectedDonations.has(d.id)
                  const stock = stockFor(d.item)
                  const problem = quantityProblems.find((p) => p.donation.id === d.id)
                  const splitMode = totalMode.has(d.id)
                  const over = !!problem && (problem.overDonation || problem.overStock)
                  return (
                    <div key={d.id} className={`rounded-lg border px-3 py-2 ${checked ? 'border-admin bg-admin-light/30' : 'border-line-soft'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-semibold text-ink">
                          <input type="checkbox" checked={checked} onChange={() => toggleDonation(d.id)} className="h-4 w-4 accent-[#A32D2D]" />
                          <span className="min-w-0">
                            <span className="block truncate">{d.item}</span>
                            <span className="block text-[10px] font-normal text-faint">
                              {donorDisplayLabel(d)} · {d.quantity} {d.unit || ''} · {stock} in stock
                            </span>
                          </span>
                        </label>
                        {checked && (
                          <div className="flex flex-col items-end gap-1">
                            <div className="flex overflow-hidden rounded border border-line">
                              <button type="button" onClick={() => switchMode(d.id, false)}
                                className={`px-2 py-1 text-[10px] font-bold ${!splitMode ? 'bg-admin text-white' : 'bg-white text-muted hover:bg-line-soft'}`}>
                                Qty / household
                              </button>
                              <button type="button" onClick={() => switchMode(d.id, true)}
                                className={`border-l border-line px-2 py-1 text-[10px] font-bold ${splitMode ? 'bg-admin text-white' : 'bg-white text-muted hover:bg-line-soft'}`}>
                                Split total
                              </button>
                            </div>
                            <label className="flex items-center gap-1.5 text-[10px] font-bold text-muted">
                              {splitMode ? `Total ${d.unit ? `(${d.unit})` : ''}` : 'Qty / household'}
                              <input
                                value={quantities[d.id] || ''}
                                onChange={(e) => setQuantities((q) => ({ ...q, [d.id]: onlyDigits(e.target.value) }))}
                                inputMode="numeric"
                                className="w-20 rounded border border-line bg-white px-2 py-1 text-xs text-ink outline-none focus:border-admin"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                      {checked && (splitMode || problem?.entered != null) && (
                        <p className={`mt-1 text-[10px] font-semibold ${over ? 'text-warn-text' : 'text-faint'}`}>
                          {splitMode
                            ? problem?.entered == null
                              ? 'Type the total in this box, then select the households to share it.'
                              : householdCount === 0
                                ? 'Select households to share this amount.'
                                : problem.perHousehold == null
                                ? `Enter at least ${householdCount} so each household gets 1.`
                                : `${problem.perHousehold} ${d.unit || ''} for each of ${householdCount} household${householdCount === 1 ? '' : 's'} = ${problem.total} ${d.unit || ''}${problem.remainder ? ` · ${problem.remainder} ${d.unit || ''} left over` : ''}`
                            : `Total to assign: ${problem.total} ${d.unit || ''} for ${householdCount} household${householdCount === 1 ? '' : 's'}`}
                          {over ? ' — exceeds donation quantity or stock' : ''}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-line-soft p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-ink">Select eligible households ({selectedHouseholds.size})</p>
                <p className="text-[11px] text-faint">
                  All registered accounts in the chosen barangay are listed, including accounts not yet verified. Selecting an unverified account verifies it when the batch is created. An unreleased QR is reused instead of creating a duplicate. Accounts already in another Pending or Ongoing batch or at their aid limit cannot be selected.
                </p>
              </div>
              <button type="button" onClick={toggleAllShown} disabled={selectableShown.length === 0}
                className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-admin-dark hover:border-admin disabled:opacity-40">
                {selectableShown.length > 0 && selectableShown.every((h) => selectedHouseholds.has(h.id))
                  ? 'Deselect shown' : `Select shown (${selectableShown.length})`}
              </button>
            </div>
            {limitSetupNeeded && (
              <p className="mb-2 rounded-lg border border-warn-text bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
                Aid limits are not set up yet. Run{' '}
                <span className="font-mono font-semibold">{LIMIT_MIGRATION}</span> in the Supabase SQL
                Editor so limits are shown and enforced.
              </p>
            )}
            <div className="mb-2 grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-muted">Barangay</span>
                <select className={inputClass} value={householdBarangay}
                  onChange={(e) => setHouseholdBarangay(e.target.value)}>
                  <option value="">All barangays</option>
                  {barangayOptions.map((b) => <option key={b} value={b}>Brgy. {b}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-muted">Search household</span>
                <input className={inputClass} placeholder="Name or barangay"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
            </div>
            {loading ? (
              <p className="text-xs text-faint">Loading households…</p>
            ) : filteredHouseholds.length === 0 ? (
              <div className="rounded-lg bg-line-soft/30 px-3 py-3">
                <p className="text-xs font-semibold text-ink">
                  No registered households{householdBarangay ? ` in Brgy. ${householdBarangay}` : ''}.
                </p>
                <p className="mt-1 text-[10px] text-faint">
                  Accounts appear here after beneficiaries register and choose a barangay. If they registered but are missing, run 20261201_verified_assigned_aid.sql in Supabase.
                </p>
              </div>
            ) : (
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {filteredHouseholds.map((h) => {
                  const state = limitFor(h)
                  const unavailable = !!h.unavailableReason
                  const atLimit = state.reached
                  const disabled = unavailable || atLimit
                  const verified = h.verification_status === 'verified'
                  const projectedAdds = selectedHouseholds.has(h.id)
                    ? projectedNewForHousehold(h)
                    : 0
                  return (
                    <label key={h.id}
                      title={atLimit ? 'Raise this household’s aid limit or archive an unreleased aid record first.' : undefined}
                      className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${disabled ? 'bg-line-soft/20 opacity-60' : 'bg-line-soft/30'}`}>
                      <input type="checkbox" disabled={disabled}
                        checked={selectedHouseholds.has(h.id)}
                        onChange={() => toggleHousehold(h.id)}
                        className="h-4 w-4 accent-[#1d5fa8]" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{displayName(h)}</span>
                        <span className="block text-[10px] font-normal text-faint">
                          Brgy. {h.barangay || 'not set'} · {h.household_size || 0} member{Number(h.household_size) === 1 ? '' : 's'}
                          {h.existingQrs.length > 0 && ` · QR ${h.existingQrs[0].serial_number}${h.existingQrs.length > 1 ? ` +${h.existingQrs.length - 1}` : ''}`}
                          {state.limit != null && ` · ${state.used}/${state.limit} aid used${projectedAdds ? ` · +${projectedAdds} new` : ''}`}
                        </span>
                      </span>
                      <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                        unavailable ? 'bg-line-soft text-muted'
                          : atLimit ? 'bg-admin-light text-admin-dark'
                            : h.existingQrs.length ? 'bg-admin-light text-admin-dark'
                              : verified ? 'bg-donor-light text-donor-dark'
                                : 'bg-warn-bg text-warn-text'
                      }`}>
                        {unavailable ? h.unavailableReason
                          : atLimit ? 'Aid limit reached'
                            : h.existingQrs.length ? `QR ready (${h.existingQrs.length})`
                              : verified ? 'Verified' : 'Pending verification'}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
            <p className="mt-2 text-[10px] text-faint">
              Showing {filteredHouseholds.length} of {households.length} registered household{households.length === 1 ? '' : 's'}
              {householdBarangay ? ` in Brgy. ${householdBarangay}` : ''}.
              {unverifiedShown.length > 0 && ` ${unverifiedShown.length} not-yet-verified account${unverifiedShown.length === 1 ? '' : 's'} will be verified when the batch is created.`}
            </p>
          </section>

          {limitProblems.length > 0 && (
            <div className="rounded-xl border border-admin bg-admin-light px-3 py-2 text-[11px] text-admin-dark">
              <p className="font-bold">Aid limit would be exceeded</p>
              <ul className="mt-1 space-y-0.5">
                {limitProblems.map((p) => (
                  <li key={p.household.id}>
                    {displayName(p.household)}: {p.projected} planned but the limit is {p.state.limit}{' '}
                    ({aidLimitPeriodLabel(p.state.period)}).
                  </li>
                ))}
              </ul>
              <p className="mt-1">Remove items or households, archive an unreleased QR, or raise the limit in Aid limits.</p>
            </div>
          )}

          <div className="rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/50 px-3 py-2 text-xs font-semibold text-beneficiary-dark">
            Up to {qrCount} QR{qrCount === 1 ? '' : 's'}: {pickedDonations.length} item{pickedDonations.length === 1 ? '' : 's'} × {householdCount} household{householdCount === 1 ? '' : 's'}.
            A household’s existing unreleased QR for the same item is reused, so no duplicate is made. Every new QR also uses one slot of the household’s aid limit. The QR appears in My aid &amp; QR; staff scan it in Release aid.
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={saving}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-faint hover:text-ink disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={saving || loading}
              className="rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? 'Creating batch…' : 'Create batch & QRs'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
