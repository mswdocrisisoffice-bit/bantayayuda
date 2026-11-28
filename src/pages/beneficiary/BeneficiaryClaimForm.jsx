import { useEffect, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import ClaimQr from '../../components/ClaimQr.jsx'
import { supabase } from '../../lib/supabase.js'
import { cachedFetch, submitDistribution } from '../../lib/offlineQueue.js'
import { onlyDigits, positiveWholeNumber } from '../../lib/quantity.js'
import { donorDisplayLabel } from '../../lib/donorDisplay.js'
import { makeClaimCode } from '../../lib/claimQr.js'

const UNITS = [
  'pcs', 'kg', 'g', 'L', 'mL', 'sacks', 'boxes', 'packs', 'bottles', 'cans',
  'sets', 'pairs', 'rolls', 'cartons', 'sachets', 'tubes', 'sheets', 'meters',
  'bundles', 'kits', 'dozen', 'gallons', 'PHP',
]

const inputClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none transition focus:border-beneficiary focus:ring-2 focus:ring-beneficiary/15'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const icons = {
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 19h2v2h-2z" /></>,
  pin: <><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></>,
}

/**
 * The distribution form now lives here: the household picks the item they
 * received and submits a claim. The generated QR is the reference staff scan
 * or type when they review and approve the claim.
 */
export default function BeneficiaryClaimForm({ household, userId, onSubmitted }) {
  const [inventory, setInventory] = useState([])
  const [donations, setDonations] = useState([])
  const [loadingStock, setLoadingStock] = useState(true)
  const [item, setItem] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')
  const [donationId, setDonationId] = useState('')
  const [code, setCode] = useState('')
  const [queued, setQueued] = useState(false)
  const [status, setStatus] = useState('') // '' | 'saving' | 'success' | 'error'
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadStock() {
      const { data } = await cachedFetch('inventory_in_stock', () =>
        supabase
          .from('inventory')
          .select('*')
          .gt('quantity_on_hand', 0)
          .order('category', { ascending: true })
          .order('item', { ascending: true })
      )
      setInventory(data || [])
      setLoadingStock(false)
    }
    loadStock()

    async function loadDonors() {
      // The RPC returns public donor names and private donors enabled by staff
      // as an initial only. The full private name never leaves the database.
      const { data, error } = await cachedFetch('claim_donor_options_v1', () =>
        supabase.rpc('claim_donor_options')
      )
      if (!error && data) {
        setDonations(data)
        return
      }

      // Older databases without the RPC can still show public donors.
      const fallback = await cachedFetch('confirmed_donations_for_claims', () =>
        supabase
          .from('donations')
          .select('id, donor_name, is_private, item, quantity, unit, created_at')
          .eq('status', 'confirmed')
          .is('archived_at', null)
          .order('created_at', { ascending: false })
      )
      setDonations(fallback.data || [])
    }
    loadDonors()
  }, [])

  const selected = inventory.find((i) => i.item === item)
  const normalItem = (value) => String(value || '').trim().toLowerCase()
  const availableDonors = donations.filter((d) => normalItem(d.item) === normalItem(item))
  const needsDonor = availableDonors.length > 0
  const claimQuantity = positiveWholeNumber(quantity)
  const overStock = selected && claimQuantity != null && claimQuantity > Number(selected.quantity_on_hand)
  const invalidQuantity = quantity !== '' && claimQuantity == null
  const canSubmit =
    !!item &&
    claimQuantity != null &&
    !overStock &&
    (!needsDonor || !!donationId) &&
    status !== 'saving'

  function resetForm() {
    setItem('')
    setQuantity('')
    setUnit('')
    setDonationId('')
    setCode('')
    setQueued(false)
    setStatus('')
    setError('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit || !userId || !household) return

    setStatus('saving')
    setError('')
    const claimCode = makeClaimCode()

    const row = {
      serial_number: claimCode,
      household_id: userId,
      donation_id: donationId || null,
      household_head: household.household_head,
      barangay: household.barangay,
      contact_primary: household.contact_number || household.phone || null,
      permanent_address: household.permanent_address || household.address || null,
      category: selected.category || null,
      item: selected.item,
      quantity: claimQuantity,
      unit: unit || selected.unit || null,
      head_last_name: household.last_name || null,
      head_first_name: household.first_name || null,
      head_middle_name: household.middle_name || null,
      family_members: household.family_members || [],
      is_4ps_beneficiary: !!household.is_4ps_beneficiary,
      date_registered: new Date().toISOString().slice(0, 10),
      status: 'pending',
    }

    const result = await submitDistribution({ row })
    if (result.error) {
      setError(result.error.message || 'Could not save your claim. Check your connection and try again.')
      setStatus('error')
      return
    }

    setCode(claimCode)
    setQueued(!!result.queued)
    setStatus('success')
    onSubmitted?.()
  }

  if (!household) {
    return (
      <Card className="mt-4 p-5">
        <h2 className="text-sm font-bold text-ink">Complete your profile first</h2>
        <p className="mt-2 text-xs text-muted">
          Your household name and barangay are needed before you can record a claim. Open “My profile”
          and ask the barangay office if a detail is locked.
        </p>
      </Card>
    )
  }

  return (
    <div className="mt-4 space-y-4">
      <Card className="overflow-hidden p-0">
        <div className="bg-gradient-to-br from-[#1e4a7a] to-[#0b2545] px-4 py-5 text-white sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10">
              <Icon path={icons.qr} className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#9cc3e8]">Record distribution</p>
              <h2 className="text-lg font-extrabold">Report the aid you received</h2>
              <p className="mt-1 text-xs text-white/70">
                Choose the item, enter the quantity, then show the QR to the MSWDO. Your claim is reviewed before it is confirmed.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 border-b border-line-soft p-4 text-xs sm:grid-cols-3 sm:p-5">
          <div className="flex items-start gap-2">
            <Icon path={icons.gift} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-beneficiary" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Household head</div>
              <div className="font-semibold text-ink">{household.household_head}</div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Icon path={icons.pin} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-beneficiary" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Barangay</div>
              <div className="font-semibold text-ink">{household.barangay}</div>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Contact</div>
            <div className="font-semibold text-ink">{household.contact_number || household.phone || '—'}</div>
          </div>
        </div>

        {status === 'success' ? (
          <div className="p-4 sm:p-6">
            <div className="rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/50 p-4 text-center">
              <p className="text-sm font-bold text-donor-dark">
                {queued ? 'Saved on this device ✓' : 'Claim submitted ✓'}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
                {queued
                  ? 'No signal right now. It will upload automatically, then you can show this QR to the MSWDO.'
                  : 'Show this QR to the barangay office or MSWDO. They will approve it and the item will appear as confirmed in your aid history.'}
              </p>
              <div className="mt-4 flex justify-center">
                <ClaimQr code={code} size={156} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                onClick={resetForm}
                className="rounded-lg bg-[#1d5fa8] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#174a85]"
              >
                Record another claim
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-ink">Relief item received <span className="text-red-600">*</span></label>
                <select
                  required
                  className={inputClass}
                  value={item}
                  disabled={loadingStock}
                  onChange={(e) => {
                    const chosen = inventory.find((i) => i.item === e.target.value)
                    setItem(e.target.value)
                    setUnit(chosen?.unit || '')
                    setQuantity('')
                    setDonationId('')
                  }}
                >
                  <option value="" disabled>
                    {loadingStock ? 'Loading items…' : inventory.length ? 'Choose an item' : 'No items available right now'}
                  </option>
                  {inventory.map((i) => (
                    <option key={i.id} value={i.item}>
                      {i.category ? `${i.category} — ` : ''}{i.item} ({i.quantity_on_hand} {i.unit || ''} available)
                    </option>
                  ))}
                </select>
              </div>

              {item && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-ink">
                    Donor / source of this item {needsDonor && <span className="text-red-600">*</span>}
                  </label>
                  <select
                    className={inputClass}
                    value={donationId}
                    onChange={(e) => setDonationId(e.target.value)}
                    required={needsDonor}
                  >
                    <option value="" disabled>
                      {availableDonors.length ? 'Choose the donor' : 'No donor listed for this item'}
                    </option>
                    {availableDonors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {donorDisplayLabel(d)} · {d.quantity} {d.unit || ''} ·{' '}
                        {new Date(d.created_at).toLocaleDateString()}
                      </option>
                    ))}
                  </select>
                  {needsDonor && (
                    <p className="mt-1 text-[11px] text-faint">
                      Staff use this to know which donor's gift this claim refers to. Private donors appear as the first letter of their name only.
                    </p>
                  )}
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
                {invalidQuantity && (
                  <p className="mt-1 text-[11px] font-semibold text-admin">
                    Whole number greater than 0 lang — walay minus o decimal.
                  </p>
                )}
                {overStock && (
                  <p className="mt-1 text-[11px] font-semibold text-warn-text">
                    Kulang ang stock — {selected.quantity_on_hand} {selected.unit || ''} na lang ang available.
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

            {error && (
              <p className="mt-3 rounded-lg border border-warn-text bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={!canSubmit}
                className="rounded-lg bg-[#1d5fa8] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#174a85] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {status === 'saving' ? 'Saving…' : 'Submit claim & get QR'}
              </button>
              <span className="text-[11px] text-faint">
                A QR code is generated as your claim reference.
              </span>
            </div>
          </form>
        )}
      </Card>
    </div>
  )
}
