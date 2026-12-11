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
  const text = String(message || '')
  if (/not verified/i.test(text)) {
    return 'One of the chosen households is not verified. Verify it in Individual aid first, then create the batch again.'
  }
  if (/unreleased aid/i.test(text)) {
    return 'This household already has an assigned QR that is not released yet. Reopen this form so it shows as “QR ready”, then add the household again. If it still fails, release or archive that QR in Individual aid first.'
  }
  if (/already in another active batch/i.test(text)) {
    return 'This household is already in another Pending or Ongoing batch. Mark that batch Completed first, then try again.'
  }
  return /relation .*batches|relation .*batch_|column .*batch_id|function is_admin|verify_household|permission denied/i.test(text)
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
  // Donations are grouped by item, so staff pick an item once even when several
  // donors gave the same thing. The save step still links each QR to a real
  // donation record for donor reports.
  const [selectedItems, setSelectedItems] = useState(() => new Set())
  // One amount per household for each chosen item. The total is computed.
  const [itemQuantities, setItemQuantities] = useState({})
  // Which donation records (donors) may be used for each item. Missing means
  // "all of them", so the default stays automatic while allowing an override.
  const [donorChoices, setDonorChoices] = useState({})
  const [selectedHouseholds, setSelectedHouseholds] = useState(() => new Set())
  // The batch name follows the chosen items and barangay until staff type
  // their own name; "Use automatic name" turns the suggestion back on.
  const [nameAuto, setNameAuto] = useState(true)
  const [search, setSearch] = useState('')
  const [householdBarangay, setHouseholdBarangay] = useState('')
  const [adminId, setAdminId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(1)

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
          // Match the batch trigger: legacy rows with no status count as
          // confirmed aid too, so they must appear as "QR ready" here instead
          // of blocking the save with "release it first".
          .or('status.eq.confirmed,status.is.null')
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
    setError('')
    if (field === 'name') setNameAuto(false)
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
    // A batch barangay in step 1 locks the household list to that barangay.
    const barangay = norm(form.barangay || householdBarangay)
    return households.filter((h) => {
      if (barangay && norm(h.barangay) !== barangay) return false
      if (!term) return true
      return norm(displayName(h)).includes(term) || norm(h.barangay).includes(term)
    })
  }, [households, search, householdBarangay, form.barangay])

  const limitFor = (h) => aidLimitState(h, h.usageRows || [], aidLimitSettings)
  // Verification is its own step in Individual aid. A batch only receives
  // households that are already verified.
  const selectableShown = filteredHouseholds.filter(
    (h) =>
      !h.unavailableReason &&
      !limitFor(h).reached &&
      h.verification_status === 'verified'
  )

  const householdCount = selectedHouseholds.size

  function stockFor(item) {
    const found = inventory.find((i) => norm(i.item) === norm(item))
    // Negative legacy stock is treated as empty, so it never disables the form.
    return found ? Math.max(0, Number(found.quantity_on_hand) || 0) : 0
  }

  // One row per item, however many donation records or donors it came from.
  const itemGroups = useMemo(() => {
    const map = new Map()
    donations.forEach((d) => {
      // Same item and unit share one row; "Rice (kg)" and "Rice (sack)" stay apart.
      const itemKey = norm(d.item)
      const key = itemKey ? `${itemKey}::${norm(d.unit)}` : d.id
      if (!map.has(key)) {
        map.set(key, {
          key,
          item: d.item,
          unit: d.unit || '',
          donations: [],
          available: 0,
          availableKnown: true,
        })
      }
      const g = map.get(key)
      g.donations.push(d)
      if (!g.unit && d.unit) g.unit = d.unit
      const qty = positiveWholeNumber(d.quantity)
      if (qty == null) g.availableKnown = false
      else g.available += qty
    })
    return [...map.values()]
      .map((g) => ({
        ...g,
        // Oldest donation first: the same rule is used when saving, so the
        // preview and the recorded donor link always agree.
        donations: [...g.donations].sort(
          (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)
        ),
      }))
      .sort((a, b) => a.item.localeCompare(b.item))
  }, [donations])

  const pickedGroups = itemGroups.filter((g) => selectedItems.has(g.key))
  const qrCount = pickedGroups.length * householdCount

  // Readable default name: what is being given, then where. More than three
  // items are shortened so the name stays usable in lists and reports.
  const suggestedName = (() => {
    const itemNames = pickedGroups.map((g) => g.item).filter(Boolean)
    const shownItems = itemNames.length > 3
      ? `${itemNames.slice(0, 3).join(', ')} +${itemNames.length - 3}`
      : itemNames.join(', ')
    const barangay = form.barangay || householdBarangay
    const parts = [shownItems ? `${shownItems} distribution` : 'Aid distribution']
    if (barangay) parts.push(`Brgy. ${barangay}`)
    return parts.join(' · ')
  })()

  useEffect(() => {
    if (!nameAuto) return
    setForm((f) => (f.name === suggestedName ? f : { ...f, name: suggestedName }))
  }, [nameAuto, suggestedName])

  function chosenDonationIds(g) {
    return donorChoices[g.key] ?? g.donations.map((d) => d.id)
  }

  function chosenDonations(g) {
    const ids = new Set(chosenDonationIds(g))
    return g.donations.filter((d) => ids.has(d.id))
  }

  /* How many whole households this item can still cover at the typed amount,
     using only the donor records staff kept ticked. Each donation is counted
     separately (leftovers cannot be combined), and stock is checked too. */
  function capacityFor(g, perHousehold) {
    if (!perHousehold) return null
    let capacity = 0
    let unlimited = false
    for (const d of chosenDonations(g)) {
      const qty = positiveWholeNumber(d.quantity)
      if (qty == null) unlimited = true
      else capacity += Math.floor(qty / perHousehold)
    }
    return unlimited ? Infinity : capacity
  }

  function itemInfo(g) {
    const perHousehold = positiveWholeNumber(itemQuantities[g.key])
    const stock = stockFor(g.item)
    const total = perHousehold == null ? null : perHousehold * householdCount
    const byAvailable = capacityFor(g, perHousehold)
    const byStock = perHousehold ? Math.floor(stock / perHousehold) : null
    const maxHouseholds = perHousehold
      ? Math.min(byAvailable ?? Infinity, byStock ?? Infinity)
      : null
    return {
      group: g,
      perHousehold,
      total,
      stock,
      donorCount: chosenDonations(g).length,
      maxHouseholds: Number.isFinite(maxHouseholds) ? maxHouseholds : null,
      overAvailable: byAvailable != null && Number.isFinite(byAvailable) && householdCount > byAvailable,
      overStock: byStock != null && householdCount > byStock,
      overHouseholds: maxHouseholds != null && householdCount > maxHouseholds,
    }
  }

  function toggleItem(key) {
    setError('')
    const adding = !selectedItems.has(key)
    setSelectedItems((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
    if (adding) {
      setItemQuantities((q) => ({ ...q, [key]: q[key] || '1' }))
      const group = itemGroups.find((g) => g.key === key)
      setDonorChoices((c) => ({ ...c, [key]: c[key] ?? (group?.donations.map((d) => d.id) || []) }))
    } else {
      setDonorChoices((c) => {
        const next = { ...c }
        delete next[key]
        return next
      })
    }
  }

  function toggleDonor(groupKey, donationId) {
    setError('')
    const group = itemGroups.find((g) => g.key === groupKey)
    if (!group) return
    setDonorChoices((prev) => {
      const current = prev[groupKey] ?? group.donations.map((d) => d.id)
      const next = current.includes(donationId)
        ? current.filter((id) => id !== donationId)
        : [...current, donationId]
      return { ...prev, [groupKey]: next }
    })
  }

  function setAllDonors(groupKey, all) {
    setError('')
    const group = itemGroups.find((g) => g.key === groupKey)
    if (!group) return
    setDonorChoices((prev) => ({
      ...prev,
      [groupKey]: all ? group.donations.map((d) => d.id) : [],
    }))
  }

  function toggleHousehold(id) {
    setError('')
    setSelectedHouseholds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllShown() {
    setError('')
    const ids = selectableShown.map((h) => h.id)
    const allShown = ids.length > 0 && ids.every((id) => selectedHouseholds.has(id))
    setSelectedHouseholds((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => (allShown ? next.delete(id) : next.add(id)))
      return next
    })
  }

  const quantityProblems = pickedGroups.map(itemInfo)
  const hasQuantityProblem = quantityProblems.some(
    (p) => p.perHousehold == null || p.overAvailable || p.overStock || p.overHouseholds
  )

  /* Existing unreleased QRs are reused by item, so only missing items create
     new aid records. */
  function projectedNewForHousehold(h) {
    const existingItems = new Set((h.existingQrs || []).map((q) => norm(q.item)))
    return pickedGroups.filter((g) => !existingItems.has(norm(g.item))).length
  }

  /* Which donation records will be consumed for this item, oldest first. This
     answers "kinsa nga donation ang nahatag" even when several donors gave the
     same item (cash, rice, etc.). */
  function allocationFor(g, perHousehold) {
    if (!perHousehold) return []
    let needed = 0
    selectedHouseholds.forEach((id) => {
      const h = households.find((x) => x.id === id)
      const alreadyCovered = (h?.existingQrs || []).some((q) => norm(q.item) === norm(g.item))
      if (!alreadyCovered) needed += 1
    })
    const out = []
    for (const d of chosenDonations(g)) {
      if (needed <= 0) break
      const qty = positiveWholeNumber(d.quantity)
      const covers = qty == null ? needed : Math.floor(qty / perHousehold)
      const householdsGiven = Math.min(needed, covers)
      if (householdsGiven <= 0) continue
      out.push({
        donation: d,
        households: householdsGiven,
        amount: householdsGiven * perHousehold,
      })
      needed -= householdsGiven
    }
    return out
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
    if (pickedGroups.length === 0 || householdCount === 0) {
      setError('Choose at least one item and one household.')
      return
    }
    if (hasQuantityProblem) {
      setError('Check the amounts: whole numbers only, within the donation and stock, and enough for the selected households.')
      return
    }
    if (limitProblems.length > 0) {
      const names = limitProblems
        .map((p) => `${displayName(p.household)} (${p.projected} of ${p.state.limit})`)
        .join(', ')
      setError(
        `Aid limit exceeded for ${names}. Remove items or households, or raise the limit in Aid limits.`
      )
      return
    }

    setSaving(true)
    let batchId = null
    let chosenHouseholds = []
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

      chosenHouseholds = households.filter((h) => selectedHouseholds.has(h.id))

      // The household list was loaded when the modal opened. Another tab may
      // have assigned aid since then (or a legacy row may have no status), so
      // pull the live unreleased rows that the database guard counts and move
      // them into this batch as well.
      const { data: liveAid, error: liveAidError } = await supabase
        .from('distributions')
        .select('id, household_id, serial_number, item, status, batch_id')
        .in('household_id', chosenHouseholds.map((h) => h.id))
        .is('released_at', null)
        .is('archived_at', null)
        .or('status.eq.confirmed,status.is.null')
      if (liveAidError) throw liveAidError

      const otherBatchIds = [...new Set(
        (liveAid || [])
          .map((r) => r.batch_id)
          .filter((id) => id && id !== batch.id)
      )]
      let activeOtherBatches = new Set()
      if (otherBatchIds.length) {
        const { data: otherBatches, error: otherBatchesError } = await supabase
          .from('batches')
          .select('id, status')
          .in('id', otherBatchIds)
        if (otherBatchesError) throw otherBatchesError
        activeOtherBatches = new Set(
          (otherBatches || []).filter((b) => b.status !== 'completed').map((b) => b.id)
        )
      }

      const liveByHousehold = new Map()
      for (const row of liveAid || []) {
        if (row.batch_id === batch.id) continue
        if (row.batch_id && activeOtherBatches.has(row.batch_id)) {
          const household = chosenHouseholds.find((h) => h.id === row.household_id)
          throw new Error(
            `${displayName(household)} is already in another active batch. Mark that batch Completed first.`
          )
        }
        if (!liveByHousehold.has(row.household_id)) liveByHousehold.set(row.household_id, [])
        liveByHousehold.get(row.household_id).push(row)
      }

      // Reuse existing unreleased QRs instead of handing a household two QR
      // codes. Move them into this batch first so the database guard sees them
      // as part of the plan rather than aid outside it.
      const usedCodes = new Set(
        chosenHouseholds.flatMap((h) => (h.existingQrs || []).map((q) => q.serial_number))
      )
      const firstByHousehold = new Map()
      const rows = []

      // Each item group is backed by one or more donation records. Slots track
      // how many households each donation can still cover at the typed amount.
      const slotsByGroup = new Map()
      quantityProblems.forEach((p) => {
        slotsByGroup.set(
          p.group.key,
          chosenDonations(p.group).map((d) => {
            const qty = positiveWholeNumber(d.quantity)
            return {
              donation: d,
              left: qty == null ? Infinity : Math.floor(qty / p.perHousehold),
            }
          })
        )
      })
      const donationPerHousehold = new Map()

      for (const h of chosenHouseholds) {
        const existing = [...(h.existingQrs || [])]
        for (const q of liveByHousehold.get(h.id) || []) {
          if (existing.some((e) => e.id === q.id)) continue
          existing.push(q)
          if (q.serial_number) usedCodes.add(q.serial_number)
        }
        for (const q of existing) {
          const { error: linkError } = await supabase
            .from('distributions')
            .update({ batch_id: batch.id })
            .eq('id', q.id)
          if (linkError) throw linkError
          reusedIds.add(q.id)
          if (!firstByHousehold.has(h.id)) firstByHousehold.set(h.id, q.id)
        }

        // An existing unreleased QR already covers that item for this household.
        const coveredItems = new Set(existing.map((q) => norm(q.item)))

        for (const p of quantityProblems) {
          if (coveredItems.has(norm(p.group.item))) continue
          const slots = slotsByGroup.get(p.group.key) || []
          const slot = slots.find((s) => s.left > 0)
          if (!slot) throw new Error(`Not enough ${p.group.item} left for ${displayName(h)}.`)
          slot.left -= 1
          donationPerHousehold.set(slot.donation.id, p.perHousehold)

          const code = uniqueCode(usedCodes)
          rows.push({
            batch_id: batch.id,
            serial_number: code,
            household_id: h.id,
            donation_id: slot.donation.id,
            household_head: displayName(h),
            barangay: h.barangay,
            contact_primary: h.contact_number || h.phone || null,
            permanent_address: h.permanent_address || h.address || null,
            category: slot.donation.category || null,
            item: p.group.item,
            quantity: p.perHousehold,
            unit: p.group.unit || slot.donation.unit || null,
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

      if (donationPerHousehold.size) {
        const { error: linkDonationsError } = await supabase
          .from('batch_donations')
          .insert(
            [...donationPerHousehold.entries()].map(([donationId, perHousehold]) => ({
              batch_id: batch.id,
              donation_id: donationId,
              quantity_per_household: perHousehold,
            }))
          )
        if (linkDonationsError) throw linkDonationsError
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
      const text = String(err?.message || '')
      const names = /unreleased aid/i.test(text) && chosenHouseholds.length
        ? ` Selected: ${chosenHouseholds.map(displayName).join(', ')}.`
        : ''
      setError(`${migrationError(text)}${names}`)
    }
  }

  function goNext() {
    setError('')
    if (step === 1) {
      if (!form.name.trim()) { setError('Batch name is required.'); return }
      if (!form.batchNumber.trim()) { setError('Batch number is required.'); return }
      setStep(2)
      return
    }
    if (step === 2) {
      if (pickedGroups.length === 0) { setError('Choose at least one item.'); return }
      if (hasQuantityProblem) {
        setError('Check the amounts: use whole numbers, and make sure the total fits the donated quantity, the stock, and the number of households.')
        return
      }
      setStep(3)
    }
  }

  function handleSubmit(e) {
    if (step < 3) {
      e.preventDefault()
      goNext()
      return
    }
    save(e)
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
            <p className="text-xs text-faint">Three short steps: details, donations, households.</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close"
            className="shrink-0 rounded-lg px-2.5 py-1 text-sm font-semibold text-faint hover:bg-line-soft hover:text-ink disabled:opacity-50">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-4 pb-0 sm:p-5 sm:pb-0">
          {/* Three short steps instead of one long form. */}
          <ol className="grid grid-cols-3 gap-1.5">
            {[
              { n: 1, label: 'Details' },
              { n: 2, label: 'Donations' },
              { n: 3, label: 'Households' },
            ].map((s) => {
              const active = step === s.n
              const done = step > s.n
              return (
                <li key={s.n}>
                  <button
                    type="button"
                    onClick={() => { if (s.n < step) { setError(''); setStep(s.n) } }}
                    disabled={s.n > step}
                    className={`flex w-full items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                      active
                        ? 'border-admin bg-admin text-white'
                        : done
                          ? 'border-admin/30 bg-admin-light text-admin-dark'
                          : 'border-line-soft bg-white text-faint'
                    }`}
                  >
                    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] ${
                      active ? 'bg-white text-admin' : done ? 'bg-admin text-white' : 'bg-line-soft text-muted'
                    }`}>
                      {done ? '✓' : s.n}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </button>
                </li>
              )
            })}
          </ol>

          {error && (
            <p role="alert" className="rounded-lg border border-warn-text bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">
              {error}
            </p>
          )}

          {step === 1 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-ink">Batch name <span className="text-red-600">*</span></label>
                <button
                  type="button"
                  onClick={() => setNameAuto(true)}
                  disabled={nameAuto}
                  className="rounded-full border border-line px-2 py-0.5 text-[10px] font-bold text-muted transition hover:border-admin hover:text-admin-dark disabled:cursor-default disabled:opacity-50"
                >
                  {nameAuto ? 'Automatic' : 'Use automatic name'}
                </button>
              </div>
              <input required className={inputClass} placeholder="e.g. Rice distribution · Brgy. Alae"
                value={form.name} onChange={(e) => update('name', e.target.value)} />
              <p className="mt-1 text-[10px] text-faint">
                {nameAuto
                  ? 'Follows the chosen items and barangay. Type your own name to override it.'
                  : 'Custom name. Tap “Use automatic name” to follow the items and barangay again.'}
              </p>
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
          )}

          {step === 2 && (
          <section className="rounded-xl border border-line-soft p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-ink">Choose items ({selectedItems.size})</p>
                <p className="text-[11px] text-faint">
                  One row per item, even when several donors gave the same thing. Tick which donor records to use (oldest first), then set how much each household gets.
                </p>
              </div>
            </div>
            {loading ? (
              <p className="text-xs text-faint">Loading donations…</p>
            ) : itemGroups.length === 0 ? (
              <p className="text-xs text-faint">No available confirmed donations.</p>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto">
                {itemGroups.map((g) => {
                  const checked = selectedItems.has(g.key)
                  const stock = stockFor(g.item)
                  const problem = quantityProblems.find((p) => p.group.key === g.key)
                  const over = !!problem && (problem.overAvailable || problem.overStock || problem.overHouseholds)
                  const donorLabels = [...new Set(g.donations.map((d) => donorDisplayLabel(d)))]
                  return (
                    <div key={g.key} className={`rounded-lg border px-3 py-2 ${checked ? 'border-admin bg-admin-light/30' : 'border-line-soft'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-semibold text-ink">
                          <input type="checkbox" checked={checked} onChange={() => toggleItem(g.key)} className="h-4 w-4 accent-[#A32D2D]" />
                          <span className="min-w-0">
                            <span className="block truncate">{g.item}</span>
                            <span className="block text-[10px] font-normal text-faint">
                              {g.availableKnown ? g.available : `${g.available}+`} {g.unit || ''} available · {stock} in stock · {g.donations.length} donation{g.donations.length === 1 ? '' : 's'}
                            </span>
                            <span className="block truncate text-[10px] font-normal text-faint">
                              From: {donorLabels.slice(0, 3).join(', ')}{donorLabels.length > 3 ? ` +${donorLabels.length - 3}` : ''}
                            </span>
                          </span>
                        </label>
                        {checked && (
                          <div className="flex flex-col items-end gap-1">
                            <label className="flex items-center gap-1.5 text-[10px] font-bold text-muted">
                              Amount each
                              <input
                                value={itemQuantities[g.key] || ''}
                                onChange={(e) => setItemQuantities((q) => ({ ...q, [g.key]: onlyDigits(e.target.value) }))}
                                inputMode="numeric"
                                className="w-20 rounded border border-line bg-white px-2 py-1 text-xs text-ink outline-none focus:border-admin"
                              />
                              {g.unit && <span className="font-normal text-faint">{g.unit}</span>}
                            </label>
                            <span className="text-[10px] text-faint">
                              {problem?.maxHouseholds != null
                                ? `Covers up to ${problem.maxHouseholds} household${problem.maxHouseholds === 1 ? '' : 's'}`
                                : 'Type an amount'}
                            </span>
                          </div>
                        )}
                      </div>
                      {checked && (
                        <p className={`mt-1 text-[10px] font-semibold ${over ? 'text-warn-text' : 'text-faint'}`}>
                          {problem?.perHousehold == null
                            ? 'Type how much each household gets.'
                            : householdCount === 0
                              ? `${problem.perHousehold} ${g.unit || ''} each. Select households in the next step to see the total.`
                              : `${problem.perHousehold} ${g.unit || ''} × ${householdCount} household${householdCount === 1 ? '' : 's'} = ${problem.total} ${g.unit || ''}.`}
                          {problem?.overAvailable ? ' Not enough donated items for these households.' : ''}
                          {problem?.overStock ? ` Not enough stock (${problem.stock} ${g.unit || ''}).` : ''}
                          {problem?.overHouseholds ? ` Too many households: lower the amount or keep at most ${problem.maxHouseholds}.` : ''}
                        </p>
                      )}
                      {checked && (
                        <div className="mt-2 rounded-lg border border-line-soft bg-white/70 p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-muted">
                              Donors to use ({chosenDonationIds(g).length}/{g.donations.length})
                            </span>
                            <span className="flex gap-1">
                              <button type="button" onClick={() => setAllDonors(g.key, true)}
                                className="rounded border border-line px-1.5 py-0.5 text-[9px] font-bold text-muted hover:border-admin hover:text-admin-dark">
                                All
                              </button>
                              <button type="button" onClick={() => setAllDonors(g.key, false)}
                                className="rounded border border-line px-1.5 py-0.5 text-[9px] font-bold text-muted hover:border-admin hover:text-admin-dark">
                                Clear
                              </button>
                            </span>
                          </div>
                          <div className="mt-1 space-y-1">
                            {g.donations.map((d) => {
                              const chosen = chosenDonationIds(g).includes(d.id)
                              const qty = positiveWholeNumber(d.quantity)
                              const capacity = problem?.perHousehold
                                ? qty == null ? '∞' : Math.floor(qty / problem.perHousehold)
                                : '—'
                              return (
                                <label key={d.id} className="flex items-center gap-2 text-[10px]">
                                  <input type="checkbox" checked={chosen} onChange={() => toggleDonor(g.key, d.id)}
                                    className="h-3.5 w-3.5 accent-[#1d5fa8]" />
                                  <span className="min-w-0 flex-1 truncate">{donorDisplayLabel(d)}</span>
                                  <span className="shrink-0 text-faint">
                                    {d.quantity ?? '—'} {d.unit || g.unit || ''} · {capacity} hh
                                  </span>
                                </label>
                              )
                            })}
                          </div>
                        </div>
                      )}
                      {checked && problem?.perHousehold != null && (
                        <p className="mt-1 text-[10px] font-semibold text-admin-dark">
                          {(() => {
                            const allocation = allocationFor(g, problem.perHousehold)
                            if (allocation.length === 0) return 'Existing unreleased QR will be reused.'
                            return `Will use: ${allocation.map((a) => `${donorDisplayLabel(a.donation)} (${a.households} hh · ${a.amount} ${g.unit || ''})`.trim()).join(' · ')}`
                          })()}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
          )}

          {step === 3 && (
          <section className="rounded-xl border border-line-soft p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-ink">Select households ({selectedHouseholds.size})</p>
                <p className="text-[11px] text-faint">
                  Choose who receives the aid. Only verified households can be added – verify them first in Individual aid.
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
                Aid limits aren’t set up. Run{' '}
                <span className="font-mono font-semibold">{LIMIT_MIGRATION}</span> in Supabase.
              </p>
            )}
            <div className="mb-2 grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-muted">Barangay</span>
                <select className={inputClass} value={form.barangay || householdBarangay}
                  disabled={!!form.barangay}
                  onChange={(e) => setHouseholdBarangay(e.target.value)}>
                  <option value="">All barangays</option>
                  {barangayOptions.map((b) => <option key={b} value={b}>Brgy. {b}</option>)}
                </select>
                {form.barangay && (
                  <span className="mt-1 block text-[10px] text-faint">
                    Locked to Brgy. {form.barangay} from step 1. Clear the batch barangay to choose another.
                  </span>
                )}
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
                  Accounts appear after beneficiaries register. Missing? Run 20261201_verified_assigned_aid.sql in Supabase.
                </p>
              </div>
            ) : (
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {filteredHouseholds.map((h) => {
                  const state = limitFor(h)
                  const unavailable = !!h.unavailableReason
                  const atLimit = state.reached
                  const verified = h.verification_status === 'verified'
                  const disabled = unavailable || atLimit || !verified
                  const projectedAdds = selectedHouseholds.has(h.id)
                    ? projectedNewForHousehold(h)
                    : 0
                  return (
                    <label key={h.id}
                      title={
                        !verified
                          ? 'Verify this household first in Individual aid, then add it to a batch.'
                          : atLimit
                            ? 'Raise this household’s aid limit or archive an unreleased aid record first.'
                            : undefined
                      }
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
                          : !verified ? 'Verify first'
                            : atLimit ? 'Aid limit reached'
                              : h.existingQrs.length ? `QR ready (${h.existingQrs.length})`
                                : 'Verified'}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
            <p className="mt-2 text-[10px] text-faint">
              Showing {filteredHouseholds.length} of {households.length} household{households.length === 1 ? '' : 's'}
              {householdBarangay ? ` in Brgy. ${householdBarangay}` : ''}.
              Unverified households are listed but cannot be selected.
            </p>
          </section>
          )}

          {step === 3 && (
          <>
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
              <p className="mt-1">Remove items or households, or raise the limit in Aid limits.</p>
            </div>
          )}

          <div className="rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/50 px-3 py-2 text-xs font-semibold text-beneficiary-dark">
            <p className="font-bold">Ready to create</p>
            <p className="mt-0.5 font-normal">
              {pickedGroups.length} item{pickedGroups.length === 1 ? '' : 's'} × {householdCount} household{householdCount === 1 ? '' : 's'} = up to {qrCount} QR{qrCount === 1 ? '' : 's'}.
              Existing unreleased QRs are reused. Each new QR uses one aid-limit slot.
            </p>
            {quantityProblems.some((p) => allocationFor(p.group, p.perHousehold).length > 0) && (
              <div className="mt-2 space-y-1 border-t border-beneficiary-border pt-2 font-normal">
                <p className="font-bold">Donation records that will be used (oldest first)</p>
                {quantityProblems.map((p) => {
                  const allocation = allocationFor(p.group, p.perHousehold)
                  if (allocation.length === 0) return null
                  return (
                    <div key={p.group.key}>
                      <span className="font-bold">{p.group.item}:</span>{' '}
                      {allocation.map((a) => `${donorDisplayLabel(a.donation)} (${a.households} hh · ${a.amount} ${p.group.unit || ''})`.trim()).join(' · ')}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          </>
          )}

          {/* Sticky actions: the next step is always in the same place. */}
          <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-2 border-t border-line-soft bg-white px-4 py-3 sm:-mx-5 sm:px-5">
            <button type="button" onClick={() => (step === 1 ? onClose() : setStep(step - 1))} disabled={saving}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-faint hover:text-ink disabled:opacity-50">
              {step === 1 ? 'Cancel' : '← Back'}
            </button>
            <div className="min-w-0 text-right text-[10px] font-semibold text-faint">
              {pickedGroups.length} item{pickedGroups.length === 1 ? '' : 's'} · {householdCount} household{householdCount === 1 ? '' : 's'}
            </div>
            {step < 3 ? (
              <button type="button" onClick={goNext}
                className="rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark">
                {step === 1 ? 'Next: choose donations →' : 'Next: choose households →'}
              </button>
            ) : (
              <button type="submit" disabled={saving || loading}
                className="rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? 'Creating batch…' : 'Create batch & generate QR codes'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
