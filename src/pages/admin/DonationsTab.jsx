import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { supabase } from '../../lib/supabase.js'
import { submitDonation, cachedFetch } from '../../lib/offlineQueue.js'
import { onlyDigits, positiveWholeNumber } from '../../lib/quantity.js'
import { expiryInfo, itemCanExpire } from '../../lib/expiry.js'
import { loadStaffIdentity } from '../../lib/staffIdentity.js'
import { UNITS, suggestUnit, unitMismatch } from '../../lib/units.js'
import { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'

/* ── Built-in donation category → item list ── */
export const CATEGORIES = {
  'Medical & Health Supplies': [
    'Bandages', 'Gauze', 'Medical tape', 'Antiseptic wipes', 'Tweezers', 'Scissors',
    'Pain relievers (ibuprofen/acetaminophen)', 'Antacids', 'Cold medicine', 'Rehydration salts',
    'Crutches', 'Wheelchairs', 'Splints', 'Blood pressure monitors',
    'Face masks', 'Medical gloves', 'Hand sanitizer',
  ],
  'Food & Nutrition': [
    'Canned vegetables', 'Canned fruits', 'Canned soups', 'Canned beans', 'Canned tuna', 'Canned chicken',
    'Rice', 'Pasta', 'Oats', 'Lentils', 'Dried beans', 'Flour',
    'Infant formula', 'Baby food jars', 'Baby cereals',
    'Granola bars', 'Nuts', 'Dried fruit', 'Peanut butter', 'Crackers',
    'Bottled water', 'Shelf-stable milk', 'Powdered milk',
  ],
  'Hygiene & Personal Care': [
    'Bar soap', 'Body wash', 'Shampoo', 'Conditioner', 'Deodorant',
    'Toothbrushes', 'Toothpaste', 'Dental floss',
    'Toilet paper', 'Wet wipes', 'Tissues', 'Trash bags',
    'Pads', 'Tampons', 'Menstrual cups',
    'Diapers', 'Baby wipes', 'Diaper rash cream',
  ],
  'Clothing & Linens': [
    'Shirts', 'Pants', 'Jackets', 'Coats', 'Socks', 'Underwear (new)',
    'Sneakers', 'Boots', 'Sandals',
    'Blankets', 'Sleeping bags', 'Sheets', 'Pillows',
    'Towels', 'Washcloths',
    'Raincoats', 'Umbrellas', 'Hats', 'Gloves', 'Scarves',
  ],
  'Shelter & Survival Gear': [
    'Tents', 'Tarps', 'Ropes', 'Ground mats',
    'Flashlights', 'Headlamps', 'Batteries', 'Multi-tools', 'Duct tape',
    'Portable stoves', 'Fuel canisters', 'Pots', 'Pans', 'Disposable utensils',
    'Hand warmers', 'Emergency space blankets',
  ],
  'Education & Child Development': [
    'Notebooks', 'Paper', 'Pencils', 'Pens', 'Crayons', 'Markers',
    'Backpacks', 'Calculators', 'Rulers', 'Scissors',
    'Stuffed animals', 'Small toys', 'Board games', 'Coloring books',
  ],
}

/* Free-text unit with common units as suggestions, so staff can enter units
   that are not in the list yet (for example bags of blood). */
function UnitField({ value, onChange, required = false, className = '', suggested = '' }) {
  const listId = useId()
  const options = suggested
    ? UNITS.filter((u) => !unitMismatch(suggested, u) && (u !== 'house' || suggested === 'house'))
    : UNITS
  return (
    <>
      <input
        type="text"
        list={listId}
        value={value}
        required={required}
        placeholder="e.g. bags, pcs, kg"
        onChange={(e) => onChange(e.target.value)}
        className={className}
      />
      <datalist id={listId}>
        {options.map((u) => <option key={u} value={u} />)}
      </datalist>
    </>
  )
}

export const DONOR_TYPES = [
  { value: 'non-government', label: 'Non-government / Private' },
  { value: 'government', label: 'Government' },
]

const DONOR_TYPE_HINTS = {
  government: 'From a government agency or LGU office (e.g. DSWD, barangay, municipal office).',
  'non-government': 'From a private individual, company, church, or civic organization.',
}

const OTHER = 'Other (specify)'
const OTHER_CATEGORY = 'Other category (specify)'
/* Same cutoff as Inventory, Reports and the admin Overview. */
const LOW_STOCK_THRESHOLD = 10

/* ── Built-in + custom categories (custom ones are saved in Supabase, so they stay permanently).
   Use this hook in Inventory / Reports too, instead of reading CATEGORIES directly. ── */
export function useAllCategories() {
  const [custom, setCustom] = useState([])

  const reload = useCallback(async () => {
    const { data } = await cachedFetch('categories', () =>
      supabase
        .from('donation_categories')
        .select('id, name, donation_items(id, name, unit)')
        // Older rows may have been saved without is_active — treat those as active.
        .or('is_active.eq.true,is_active.is.null')
        .order('name')
    )
    setCustom(data || [])
  }, [])

  useEffect(() => { reload() }, [reload])

  const categories = useMemo(() => {
    const merged = {}
    Object.entries(CATEGORIES).forEach(([k, v]) => { merged[k] = [...v] })
    custom.forEach((c) => {
      const list = merged[c.name] || (merged[c.name] = [])
      ;(c.donation_items || []).forEach((i) => {
        if (!list.includes(i.name)) list.push(i.name)
      })
    })
    return merged
  }, [custom])

  return { categories, custom, reload }
}

function donorDisplayName(d) {
  return d.full_name || (d.email ? d.email.split('@')[0] : 'Unnamed donor')
}

/* Recorded-by must come from a verified admin/staff profile, never free text. */
function staffDisplayName(s) {
  return (s?.full_name || '').trim() || (s?.email ? s.email.split('@')[0] : 'Staff member')
}

export function formatDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

/* Date-only value (YYYY-MM-DD from a date input) shown without a time. */
export function formatDateOnly(value) {
  if (!value) return '—'
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

/* Today as YYYY-MM-DD in the browser's local time, for the date input. */
export function todayInput() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/* One color family per category (same palette as the Reports tab). The values
   are CSS variables so the palette follows the light/dark theme. */
const CATEGORY_COLORS = {
  'Food & Nutrition':              { bg: 'var(--cat-food-bg)', accent: 'var(--cat-food)' },
  'Hygiene & Personal Care':       { bg: 'var(--cat-hygiene-bg)', accent: 'var(--cat-hygiene)' },
  'Medical & Health Supplies':     { bg: 'var(--cat-medical-bg)', accent: 'var(--cat-medical)' },
  'Clothing & Linens':             { bg: 'var(--cat-clothing-bg)', accent: 'var(--cat-clothing)' },
  'Shelter & Survival Gear':       { bg: 'var(--cat-shelter-bg)', accent: 'var(--cat-shelter)' },
  'Education & Child Development': { bg: 'var(--cat-education-bg)', accent: 'var(--cat-education)' },
}
const FALLBACK_COLOR = { bg: 'var(--cat-neutral-bg)', accent: 'var(--cat-neutral)' }

/* Custom categories get a stable color picked from their name */
const EXTRA_COLORS = [
  { bg: 'var(--cat-alt-1-bg)', accent: 'var(--cat-alt-1)' },
  { bg: 'var(--cat-alt-2-bg)', accent: 'var(--cat-alt-2)' },
  { bg: 'var(--cat-alt-3-bg)', accent: 'var(--cat-alt-3)' },
  { bg: 'var(--cat-alt-4-bg)', accent: 'var(--cat-alt-4)' },
]

/* Date filter for the Manage donations list */
const RANGE_OPTIONS = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'Last 30 days' },
]

function toLocalDate(value) {
  const x = new Date(value)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/* From/To (YYYY-MM-DD) that each quick button stands for */
function rangeDates(key) {
  if (key === 'all') return { from: '', to: '' }
  const daysBack = key === 'today' ? 0 : key === 'week' ? 6 : 29
  const from = new Date()
  from.setDate(from.getDate() - daysBack)
  return { from: toLocalDate(from), to: toLocalDate(new Date()) }
}

export function inDates(iso, from, to) {
  if (!from && !to) return true
  if (!iso) return false
  const day = toLocalDate(iso)
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}
export function categoryColor(category) {
  if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category]
  if (!category) return FALLBACK_COLOR
  let h = 0
  for (const ch of category) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return EXTRA_COLORS[h % EXTRA_COLORS.length]
}

/* ── Text input that suggests registered donors as the admin types (matches name or email) ── */
function DonorSuggestInput({
  label, value, onChange, onPick, donors,
  placeholder, required, type = 'text',
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase()
    if (!q) return []
    return donors
      .filter((d) => {
        const name = (d.full_name || '').toLowerCase()
        const email = (d.email || '').toLowerCase()
        return name.includes(q) || email.includes(q)
      })
      .slice(0, 6)
  }, [donors, value])

  // Hide the list once the typed text is exactly the one donor that matched
  const exactOnly =
    matches.length === 1 &&
    [matches[0].full_name, matches[0].email].some(
      (v) => (v || '').toLowerCase() === value.trim().toLowerCase()
    )
  const showList = open && matches.length > 0 && !exactOnly

  function pick(d) {
    onPick(d)
    setOpen(false)
  }

  function handleKeyDown(e) {
    if (!showList) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % matches.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i - 1 + matches.length) % matches.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(matches[active] || matches[0])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <label className="mb-1.5 block text-xs font-bold text-ink">{label}</label>
      <input
        required={required}
        type={type}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
      />

      {showList && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-line-soft bg-white shadow-[0_6px_16px_rgba(0,0,0,0.15)]">
          <div className="border-b border-line-soft bg-line-soft/40 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">
            Registered donors
          </div>
          {matches.map((d, i) => (
            <button
              key={d.id}
              type="button"
              // mousedown (not click) so the input doesn't blur before we pick
              onMouseDown={(e) => {
                e.preventDefault()
                pick(d)
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex w-full items-center gap-3 px-3 py-2 text-left transition ${
                i === active ? 'bg-admin-light' : 'bg-white'
              }`}
            >
              <Avatar name={donorDisplayName(d)} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">{donorDisplayName(d)}</div>
                <div className="truncate text-[11px] text-faint">{d.email}</div>
              </div>
              <span className="shrink-0 rounded-full bg-donor-light px-2 py-0.5 text-[10px] font-bold text-donor-dark">
                ✓ Has account
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const EMPTY_SUGGESTIONS = []
const MANOLO_FORTICH_CENTER = { lat: 8.37, lng: 124.86 }

/* Turn an online map result into a readable "Barangay, Town, Province" label. */
function placeLabel(p) {
  const parts = [p?.name, p?.city || p?.county || p?.district, p?.state]
    .map((part) => (part || '').trim())
    .filter(Boolean)
  const label = []
  for (const part of parts) {
    if (!label.length || label[label.length - 1].toLowerCase() !== part.toLowerCase()) {
      label.push(part)
    }
  }
  return label.join(', ')
}

/* Search places anywhere in the Philippines, biased towards Manolo Fortich. */
async function searchPlacesOnline(term, signal) {
  const params = new URLSearchParams({
    q: term,
    limit: '8',
    lang: 'en',
    lat: String(MANOLO_FORTICH_CENTER.lat),
    lon: String(MANOLO_FORTICH_CENTER.lng),
  })
  const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, { signal })
  if (!res.ok) throw new Error(`Place search failed (${res.status})`)
  const data = await res.json()
  const labels = (data.features || [])
    .filter((f) => f.properties?.countrycode === 'PH')
    .filter((f) => f.properties?.osm_key === 'place' || f.properties?.osm_value === 'administrative')
    .map((f) => placeLabel(f.properties))
    .filter(Boolean)
  return [...new Set(labels)]
}

/* ── Location input: suggests Manolo Fortich barangays, past donation places and places online ── */
function BarangaySuggestInput({
  label,
  value,
  onChange,
  required,
  size = 'md',
  extraSuggestions = EMPTY_SUGGESTIONS,
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [remote, setRemote] = useState([])
  const [searching, setSearching] = useState(false)

  const names = useMemo(() => {
    const all = new Set(BARANGAY_POSITIONS.map((b) => b.name))
    extraSuggestions.forEach((place) => {
      const name = (place || '').trim()
      if (name) all.add(name)
    })
    return [...all].sort((a, b) => a.localeCompare(b))
  }, [extraSuggestions])

  const q = value.trim().toLowerCase()
  const localMatches = useMemo(
    () => names.filter((n) => !q || n.toLowerCase().includes(q)),
    [names, q]
  )
  const isOfficial = names.some((n) => n.toLowerCase() === q)
  const allMatches = useMemo(() => {
    const seen = new Set(localMatches.map((n) => n.toLowerCase()))
    const extra = remote.filter((n) => {
      const key = n.toLowerCase()
      const first = n.split(',')[0].trim().toLowerCase()
      if (seen.has(key) || seen.has(first)) return false
      seen.add(key)
      return true
    })
    return [...localMatches, ...extra]
  }, [localMatches, remote])
  const showList = open && (allMatches.length > 0 || searching) && !isOfficial
  const pad = size === 'sm' ? 'px-3 py-2' : 'px-4 py-3'

  // Search online only after a short pause, so typing stays smooth.
  useEffect(() => {
    const term = value.trim()
    const online = typeof navigator === 'undefined' || navigator.onLine
    if (!open || term.length < 3 || isOfficial || !online) {
      setRemote([])
      setSearching(false)
      return
    }

    setSearching(true)
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        setRemote(await searchPlacesOnline(term, controller.signal))
      } catch (err) {
        if (err.name !== 'AbortError') setRemote([])
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 400)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value, open, isOfficial])

  useEffect(() => { setActive(-1) }, [remote])

  function pick(name) {
    onChange(name)
    setOpen(false)
    setActive(-1)
  }

  function handleKeyDown(e) {
    if (!showList) {
      if (e.key === 'ArrowDown') {
        setOpen(true)
        setActive(allMatches.length ? 0 : -1)
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (allMatches.length) setActive((i) => (i < 0 ? 0 : (i + 1) % allMatches.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (allMatches.length) setActive((i) => (i <= 0 ? allMatches.length - 1 : i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Enter picks a highlighted suggestion; otherwise keep whatever was typed.
      if (active >= 0 && allMatches[active]) pick(allMatches[active])
      else setOpen(false)
    } else if (e.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    }
  }

  return (
    <div className="relative">
      <label className="mb-1.5 block text-xs font-bold text-ink">{label}</label>
      <input
        required={required}
        autoComplete="off"
        placeholder="Type any barangay or place, or pick a suggestion"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setActive(-1)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setActive(-1)
        }}
        onKeyDown={handleKeyDown}
        className={`w-full rounded-xl border-2 border-line bg-white ${pad} text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10`}
      />

      {showList && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-line-soft bg-white shadow-[0_6px_16px_rgba(0,0,0,0.15)]">
          <div className="sticky top-0 border-b border-line-soft bg-line-soft/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">
            {q
              ? searching && allMatches.length === 0
                ? 'Searching places…'
                : `Suggested places · ${allMatches.length}`
              : `Manolo Fortich barangays · ${allMatches.length}`}
          </div>
          {allMatches.map((n, i) => (
            <button
              key={n}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                pick(n)
              }}
              onMouseEnter={() => setActive(i)}
              className={`block w-full px-3 py-2 text-left text-sm text-ink transition ${
                i === active ? 'bg-admin-light' : 'bg-white'
              }`}
            >
              {n}
            </button>
          ))}
          {searching && allMatches.length > 0 && (
            <div className="px-3 py-2 text-[11px] text-faint">Searching more places…</div>
          )}
          {q && !isOfficial && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                setOpen(false)
                setActive(-1)
              }}
              className="block w-full border-t border-line-soft bg-white px-3 py-2 text-left text-sm font-semibold text-admin-dark transition hover:bg-admin-light"
            >
              Use “{value.trim()}” as entered
            </button>
          )}
        </div>
      )}

      {value.trim() && !isOfficial && !open && (
        <p className="mt-1 text-[11px] font-semibold text-muted">
          ✓ Will be saved as typed. Any barangay or place is allowed.
        </p>
      )}
    </div>
  )
}

function CategoryItemFields({ categories, category, item, customItem, onCategory, onItem, onCustomItem }) {
  const itemOptions = category ? [...(categories[category] || []), OTHER] : []
  return (
    <>
      <div>
        <label className="mb-1.5 block text-xs font-bold text-ink">Category</label>
        <select
          required
          value={category}
          onChange={(e) => onCategory(e.target.value)}
          className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
        >
          <option value="" disabled>Select category</option>
          {Object.keys(categories).map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-bold text-ink">Item</label>
        <select
          required
          value={item}
          disabled={!category}
          onChange={(e) => onItem(e.target.value)}
          className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin disabled:bg-line-soft disabled:text-faint"
        >
          <option value="" disabled>{category ? 'Select item' : 'Pick a category first'}</option>
          {itemOptions.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </select>
      </div>

      {item === OTHER && (
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-bold text-ink">Specify item name</label>
          <input
            required
            placeholder="Type the item name"
            value={customItem}
            onChange={(e) => onCustomItem(e.target.value)}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
        </div>
      )}
    </>
  )
}

export function EditDonationRow({ donation, categories, onCancel, onSaved, suggestions = EMPTY_SUGGESTIONS }) {
  const known = categories[donation.category]?.includes(donation.item)
  const [form, setForm] = useState({
    category: donation.category || '',
    item: known ? donation.item : (donation.item ? OTHER : ''),
    customItem: known ? '' : (donation.item || ''),
    quantity: donation.quantity || '',
    unit: donation.unit || 'kg',
    barangay: donation.barangay || '',
    donorType: donation.donor_type || 'non-government',
    description: donation.description || '',
    isPrivate: donation.is_private || false,
    expirationDate: String(donation.expiration_date || '').slice(0, 10),
    donationDate: String(donation.donation_date || donation.created_at || '').slice(0, 10),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const suggestedUnit = suggestUnit(form.category, form.item, form.customItem)
  const canExpire = itemCanExpire(form.category, form.item === OTHER ? form.customItem : form.item)

  // A non-expiring item must not keep an old expiry date from a previous item.
  useEffect(() => {
    if (!canExpire) setForm((f) => (f.expirationDate ? { ...f, expirationDate: '' } : f))
  }, [canExpire])

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function save() {
    const quantity = positiveWholeNumber(form.quantity)
    if (quantity == null) {
      setError('Quantity must be a whole number greater than 0.')
      return
    }
    setError('')
    const finalItem = form.item === OTHER ? form.customItem : form.item
    const suggested = suggestUnit(form.category, form.item, form.customItem)
    const unit = form.unit.trim() || suggested
    if (unitMismatch(suggested, unit)) {
      setError(`“${unit}” does not match “${finalItem}”. Suggested unit: “${suggested}”.`)
      return
    }
    setSaving(true)
    const { error: saveError } = await supabase
      .from('donations')
      .update({
        category: form.category,
        item: finalItem,
        quantity,
        unit,
        barangay: form.barangay,
        donor_type: form.donorType,
        description: form.description,
        is_private: form.isPrivate,
        expiration_date: canExpire ? (form.expirationDate || null) : null,
        donation_date: form.donationDate || null,
      })
      .eq('id', donation.id)
    setSaving(false)
    if (saveError) {
      const message = String(saveError.message || '')
      setError(
        saveError.code === '42703' || /column/i.test(message)
          ? /donation_date/i.test(message)
            ? 'The database needs the donation date column. Run supabase/migrations/20261222_donation_date.sql in the Supabase SQL Editor.'
            : 'The database needs the donation expiry column. Run supabase/migrations/20261205_donation_expiration_date.sql in the Supabase SQL Editor.'
          : message || 'Could not save this donation. Try again.'
      )
    } else onSaved()
  }

  return (
    <div className="rounded-lg border border-admin bg-admin-light px-4 py-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <CategoryItemFields
          categories={categories}
          category={form.category}
          item={form.item}
          customItem={form.customItem}
          onCategory={(v) => setForm((f) => ({ ...f, category: v, item: '', customItem: '', unit: suggestUnit(v, '') }))}
          onItem={(v) => setForm((f) => ({ ...f, item: v, unit: suggestUnit(f.category, v, f.customItem) }))}
          onCustomItem={(v) => update('customItem', v)}
        />

        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">Quantity</label>
          <input
            type="text"
            inputMode="numeric"
            value={form.quantity}
            onChange={(e) => update('quantity', onlyDigits(e.target.value))}
            placeholder="Quantity"
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
          {error && <p className="mt-1 text-[11px] font-semibold text-admin">{error}</p>}
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">Unit</label>
          <UnitField
            value={form.unit}
            onChange={(v) => update('unit', v)}
            suggested={suggestedUnit}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
          {form.item && unitMismatch(suggestedUnit, form.unit) && (
            <p className="mt-1 text-[11px] font-semibold text-warn-text">
              Unit doesn’t match the item. Suggested: {suggestedUnit}.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">Date given</label>
          <input
            type="date"
            value={form.donationDate}
            onChange={(e) => update('donationDate', e.target.value)}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
        </div>

        {canExpire && (
          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">
              Expiration date <span className="font-normal text-faint">(optional)</span>
            </label>
            <input
              type="date"
              value={form.expirationDate}
              onChange={(e) => update('expirationDate', e.target.value)}
              className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
            />
            <p className="mt-1 text-[11px] text-faint">
              Saved on the donation and copied to Inventory so the expiry is correct.
            </p>
          </div>
        )}

        <div className="sm:col-span-2">
          <BarangaySuggestInput
            label="Barangay / place"
            size="sm"
            value={form.barangay}
            onChange={(v) => update('barangay', v)}
            extraSuggestions={suggestions}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-bold text-ink">Description / notes</label>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
            placeholder="e.g. Brand new, unopened. Expiry date December 2026."
            className="w-full resize-none rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">Donor type</label>
          <select
            value={form.donorType}
            onChange={(e) => update('donorType', e.target.value)}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          >
            {DONOR_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <p className="mt-1 text-xs text-faint">{DONOR_TYPE_HINTS[form.donorType]}</p>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink">Recorded by (verified staff)</label>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm text-muted">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0 text-faint">
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <span className="truncate font-semibold text-ink">{donation.recorded_by || '—'}</span>
          </div>
          <p className="mt-1 text-[11px] text-faint">
            Locked to the staff account that recorded this donation. It can no longer be edited.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-muted sm:col-span-2">
          <input
            type="checkbox"
            checked={form.isPrivate}
            onChange={(e) => update('isPrivate', e.target.checked)}
          />
          Mark donor identity as private
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-admin px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          onClick={onCancel}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-faint"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

/* ── Date range filter (From / To calendars + quick picks). Shared with the Overview page. ── */
export function DateRangeFilter({ donations, dateFrom, dateTo, setDateFrom, setDateTo, shown }) {
  const counts = useMemo(() => {
    const c = {}
    RANGE_OPTIONS.forEach((o) => {
      const { from, to } = rangeDates(o.key)
      c[o.key] = donations.filter((d) => inDates(d.created_at, from, to)).length
    })
    return c
  }, [donations])

  return (
    <div className="mb-4 overflow-hidden rounded-lg border border-line-soft">
      <div className="flex flex-wrap items-end gap-3 p-3">
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">From</label>
          <input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">To</label>
          <input
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-admin"
          />
        </div>
        {(dateFrom || dateTo) && (
          <button
            type="button"
            onClick={() => { setDateFrom(''); setDateTo('') }}
            className="rounded-full bg-admin-light px-3 py-1.5 text-[11px] font-semibold text-admin-dark hover:bg-admin/20"
          >
            Clear ✕
          </button>
        )}
        <span className="ml-auto text-[11px] font-semibold text-muted">
          Showing {shown} of {donations.length}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line-soft bg-line-soft/40 px-3 py-2.5">
        <span className="text-[10px] font-bold uppercase tracking-wide text-muted">Quick pick</span>
        {RANGE_OPTIONS.map((o) => {
          const { from, to } = rangeDates(o.key)
          const active = dateFrom === from && dateTo === to
          return (
            <button
              key={o.key}
              type="button"
              onClick={() => { setDateFrom(from); setDateTo(to) }}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                active ? 'bg-admin text-white' : 'bg-admin-light text-admin-dark hover:bg-admin/20'
              }`}
            >
              {o.label}
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  active ? 'bg-white/25 text-white' : 'bg-white text-admin-dark'
                }`}
              >
                {counts[o.key]}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ── One donation as a compact tappable box. `actions` (Edit/Archive buttons) is optional. ── */
export function DonationBox({ d, isOpen, onToggle, actions }) {
  const c = categoryColor(d.category)
  const expiry = expiryInfo(d.expiration_date)
  return (
    <div
      className={`overflow-hidden rounded-card border-t-4 bg-white shadow-[0_2px_6px_rgba(0,0,0,0.08)] ${
        isOpen ? 'sm:col-span-2 lg:col-span-3' : ''
      }`}
      style={{ borderTopColor: c.accent }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onToggle() }}
        className="cursor-pointer p-3 transition hover:bg-line-soft/40"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-ink">{d.item}</div>
            <div className="truncate text-[11px] text-faint">
              {d.donor_name || 'Anonymous'} · {d.barangay}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3 shrink-0 text-faint">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
              </svg>
              <span className="truncate">
                Recorded by <span className="font-semibold text-ink">{d.recorded_by || '—'}</span>
              </span>
            </div>
          </div>
          <span
            className="shrink-0 rounded-md px-2.5 py-1 text-xs font-bold"
            style={{ background: c.bg, color: c.accent }}
          >
            {d.quantity} {d.unit || ''}
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-muted">🕒 Given {formatDateOnly(d.donation_date || d.created_at)}</span>
          <span className="flex items-center gap-2">
            <Badge tone={d.status === 'confirmed' ? 'confirmed' : 'pending'}>{d.status}</Badge>
            <span className="text-xs text-faint">{isOpen ? '▲' : '▼'}</span>
          </span>
        </div>
      </div>

      {isOpen && (
        <div className="border-t border-line-soft bg-line-soft/30 p-4">
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2">
            <div><span className="text-faint">Category:</span> {d.category || '—'}</div>
            <div>
              <span className="text-faint">Donor type:</span>{' '}
              {d.donor_type === 'government' ? 'Government' : d.donor_type ? 'Non-government' : '—'}
            </div>
            <div><span className="text-faint">Barangay / place:</span> {d.barangay || '—'}</div>
            <div><span className="text-faint">Recorded by:</span> {d.recorded_by || '—'}</div>
            <div><span className="text-faint">Date given:</span> {formatDateOnly(d.donation_date || d.created_at)}</div>
            <div><span className="text-faint">Recorded:</span> {formatDateTime(d.created_at)}</div>
            <div>
              <span className="text-faint">Expiration date:</span>{' '}
              {expiry
                ? <span className={expiry.expired ? 'font-semibold text-admin' : ''}>{expiry.label}</span>
                : '—'}
            </div>
            <div><span className="text-faint">Donor identity:</span> {d.is_private ? 'Private' : 'Public'}</div>
          </div>

          {d.description && (
            <div className="mt-2 rounded-lg bg-white px-3 py-2 text-xs italic text-muted">
              "{d.description}"
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {d.category && <Badge tone="neutral">{d.category}</Badge>}
            {d.donor_type && (
              <Badge tone={d.donor_type === 'government' ? 'government' : 'nonGovernment'}>
                {d.donor_type === 'government' ? 'Government' : 'Non-government'}
              </Badge>
            )}
            {actions && <div className="ml-auto flex gap-2">{actions}</div>}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── One numbered section of the donation form (all sections live inside ONE card) ── */
function SectionCard({ step, title, hint, children }) {
  return (
    <section className="border-b border-line-soft">
      <div className="flex items-center gap-3 bg-gradient-to-r from-admin-light/60 to-white px-4 py-3.5 sm:px-6">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-admin text-xs font-bold text-white shadow">
          {step}
        </span>
        <div>
          <h2 className="text-sm font-bold text-ink">{title}</h2>
          {hint && <p className="text-[11px] text-faint">{hint}</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 px-4 py-5 sm:grid-cols-2 sm:px-6">{children}</div>
    </section>
  )
}

export default function DonationsTab() {
  const {
    categories: allCategories,
    custom: customCategories,
    reload: reloadCategories,
  } = useAllCategories()

  const [form, setForm] = useState({
    donorName: '',
    donorEmail: '',
    category: '',
    customCategory: '',
    item: '',
    customItem: '',
    quantity: '',
    unit: 'kg',
    barangay: '',
    donorType: 'non-government',
    recordedBy: '',
    description: '',
    isPrivate: false,
    expirationDate: '',
    donationDate: todayInput(),
    privacyConsent: false,
  })
  const [status, setStatus] = useState('')
  const [savedNote, setSavedNote] = useState('')
  const [unitTouched, setUnitTouched] = useState(false) // true once staff picks a unit by hand
  const [removingKey, setRemovingKey] = useState('') // id of the custom category/item being removed
  const [manageNote, setManageNote] = useState('')

  const [donations, setDonations] = useState([])
  const [inventory, setInventory] = useState([]) // current stock, for the priority list
  const [donors, setDonors] = useState([]) // registered donor accounts, used for suggestions
  const [staff, setStaff] = useState([]) // verified admin/staff profiles allowed in "Recorded by"
  const [currentStaffId, setCurrentStaffId] = useState('')
  const [myIdentity, setMyIdentity] = useState(null)
  const [listLoading, setListLoading] = useState(true)

  // Places already used on donation records, so they show up as suggestions next time.
  const knownDonationPlaces = useMemo(
    () => [...new Set(donations.map((d) => (d.barangay || '').trim()).filter(Boolean))],
    [donations]
  )

  async function loadDonations() {
    setListLoading(true)
    const { data } = await supabase
      .from('donations')
      .select('*')
      .neq('status', 'archived')
      .order('created_at', { ascending: false })
    setDonations(data || [])
    setListLoading(false)
  }

  async function loadInventory() {
    const { data } = await supabase
      .from('inventory')
      .select('id, category, item, unit, quantity_on_hand')
      .order('category')
      .order('item')
    setInventory(data || [])
  }

  async function loadDonors() {
    const { data } = await cachedFetch('donors', () =>
      supabase
        .from('profiles')
        .select('*')
        .eq('role', 'donor')
        .order('full_name', { ascending: true })
    )
    // Archived donor accounts keep their history but must not be picked again.
    setDonors((data || []).filter((d) => !d.archived_at))
  }

  /* Only pre-provisioned admin accounts are allowed as "Recorded by" values. */
  async function loadStaff() {
    // The signed-in staff member's own verified name (set once on the Staff
    // profile page) is the default and is merged into the verified list.
    const identity = await loadStaffIdentity()
    const uid = identity?.id || ''
    setCurrentStaffId(uid)
    setMyIdentity(identity)

    const { data } = await cachedFetch('admin_staff', () =>
      supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .eq('role', 'admin')
        .order('full_name', { ascending: true })
    )

    // Only staff who have verified a name are selectable. An account with no
    // saved name is prompted to set one on the Staff profile page instead.
    let list = (data || []).filter((s) => (s.full_name || '').trim())
    if (identity?.id && identity.fullName) {
      const self = {
        id: identity.id,
        email: identity.email || '',
        role: identity.role || 'admin',
        full_name: identity.fullName,
      }
      const index = list.findIndex((s) => s.id === identity.id)
      list = index === -1
        ? [self, ...list]
        : list.map((s) => (s.id === identity.id ? { ...s, full_name: self.full_name, email: s.email || self.email } : s))
    }
    setStaff(list)

    // Pre-fill the logged-in staff member so the usual entry is one pick.
    if (identity?.fullName) {
      setForm((f) => (f.recordedBy ? f : { ...f, recordedBy: identity.fullName }))
    }
  }

  useEffect(() => {
    loadDonations()
    loadInventory()
    loadDonors()
    loadStaff()
  }, [])

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  const isNewCategory = form.category === OTHER_CATEGORY
  const selectedStaff = staff.find((s) => staffDisplayName(s) === form.recordedBy)

  /* Unit recommended for the chosen item (pants → pcs, rice → kg …) */
  const suggestedUnit = form.category ? suggestUnit(form.category, form.item, form.customItem) : ''
  const canExpire = itemCanExpire(form.category, form.item === OTHER ? form.customItem : form.item)

  // A non-expiring item must not keep an old expiry date from a previous item.
  useEffect(() => {
    if (!canExpire) setForm((f) => (f.expirationDate ? { ...f, expirationDate: '' } : f))
  }, [canExpire])

  /* Items with no stock or ≤10 on hand are the ones to ask donors for first.
     Out-of-stock comes first, then the smallest remaining quantity. */
  const priorityItems = useMemo(() => inventory
    .filter((i) => Number(i.quantity_on_hand) <= LOW_STOCK_THRESHOLD)
    .sort((a, b) => {
      const aOut = Number(a.quantity_on_hand) <= 0 ? 0 : 1
      const bOut = Number(b.quantity_on_hand) <= 0 ? 0 : 1
      return aOut - bOut || Number(a.quantity_on_hand) - Number(b.quantity_on_hand)
    }), [inventory])

  const stockByItem = useMemo(() => {
    const map = {}
    inventory.forEach((i) => { map[`${i.category}|${i.item}`] = Number(i.quantity_on_hand) })
    return map
  }, [inventory])

  function optionLabel(category, name) {
    const qty = stockByItem[`${category}|${name}`]
    if (qty == null) return name
    if (qty <= 0) return `${name} — No stock`
    if (qty <= LOW_STOCK_THRESHOLD) return `${name} — ${qty} left (low)`
    return name
  }

  /* Tap a priority item to pre-fill the form, even for a custom category/item. */
  function pickPriorityItem(row) {
    const category = row.category && allCategories[row.category] ? row.category : OTHER_CATEGORY
    const known = category !== OTHER_CATEGORY && (allCategories[category] || []).includes(row.item)
    setUnitTouched(false)
    setForm((f) => ({
      ...f,
      category,
      customCategory: category === OTHER_CATEGORY ? (row.category || f.customCategory) : '',
      item: known ? row.item : OTHER,
      customItem: known ? '' : (row.item || ''),
      unit: known ? suggestUnit(category, row.item) : suggestUnit(category, OTHER, row.item),
      expirationDate: '',
    }))
    window.setTimeout(() => {
      document.getElementById('donation-item-field')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
  }

  function handleCategoryChange(v) {
    setUnitTouched(false)
    setForm((f) => ({
      ...f,
      category: v,
      customCategory: '',
      // a brand-new category has no item list yet, so the item is typed in
      item: v === OTHER_CATEGORY ? OTHER : '',
      customItem: '',
      unit: suggestUnit(v, v === OTHER_CATEGORY ? OTHER : ''),
      expirationDate: '',
    }))
  }

  function handleItemChange(v) {
    setUnitTouched(false)
    setForm((f) => ({ ...f, item: v, customItem: '', unit: suggestUnit(f.category, v, ''), expirationDate: '' }))
  }

  function handleCustomItemChange(v) {
    setForm((f) => ({
      ...f,
      customItem: v,
      unit: unitTouched ? f.unit : suggestUnit(f.category, OTHER, v),
    }))
  }

  /* ── Remove custom categories/items added through “Other (specify)” ──
     Built-in categories/items are hard-coded and cannot be removed. */
  async function removeCustomItem(cat, item) {
    if (!item?.id) return
    const label = item.name
    if (!window.confirm(`Remove the item “${label}” from ${cat.name}? Donations already recorded keep their item name.`)) return

    setRemovingKey(item.id)
    setManageNote('')

    let { error } = await supabase.from('donation_items').delete().eq('id', item.id)
    if (error) {
      // Some databases prefer hiding the row instead of deleting it.
      const fallback = await supabase.from('donation_items').update({ is_active: false }).eq('id', item.id)
      error = fallback.error
    }
    setRemovingKey('')

    if (error) {
      setManageNote(`Could not remove “${label}”: ${error.message}`)
      return
    }

    if (form.item === label) handleItemChange('')
    setManageNote(`Removed the item “${label}”.`)
    await reloadCategories()
  }

  async function removeCustomCategory(cat) {
    if (!cat?.id) return
    const label = cat.name

    if (CATEGORIES[label]) {
      setManageNote('Built-in categories cannot be removed. You can remove their custom items one by one.')
      return
    }

    if (!window.confirm(`Remove the custom category “${label}” and its items? Donations already recorded keep their names.`)) return

    setRemovingKey(cat.id)
    setManageNote('')

    // Delete the items first in case the database has a restricting foreign key.
    const itemRes = await supabase.from('donation_items').delete().eq('category_id', cat.id)
    let error = itemRes.error
    if (!error) {
      const catRes = await supabase.from('donation_categories').delete().eq('id', cat.id)
      error = catRes.error
    }
    if (error) {
      const fallback = await supabase.from('donation_categories').update({ is_active: false }).eq('id', cat.id)
      error = fallback.error
    }
    setRemovingKey('')

    if (error) {
      setManageNote(`Could not remove “${label}”: ${error.message}`)
      return
    }

    if (form.category === label) handleCategoryChange('')
    setManageNote(`Removed the category “${label}”.`)
    await reloadCategories()
  }

  /* The donor account that matches the typed email (if any) */
  const matchedDonor = useMemo(() => {
    const email = form.donorEmail.trim().toLowerCase()
    if (email) return donors.find((d) => (d.email || '').toLowerCase() === email) || null

    // No email typed: link by name when exactly one registered donor has that name
    const name = form.donorName.trim().toLowerCase()
    if (!name) return null
    const same = donors.filter(
      (d) => (d.full_name || '').toLowerCase() === name || donorDisplayName(d).toLowerCase() === name
    )
    return same.length === 1 ? same[0] : null
  }, [donors, form.donorEmail, form.donorName])

  /* Their earlier donations, for a quick "returning donor" summary */
  const donorHistory = useMemo(() => {
    if (!matchedDonor) return []
    return donations.filter((d) => d.donor_id === matchedDonor.id)
  }, [donations, matchedDonor])

  /* Picking a suggestion fills in everything we already know about that donor */
  function pickDonor(d) {
    setForm((f) => ({
      ...f,
      donorName: donorDisplayName(d),
      donorEmail: d.email || '',
      donorType: DONOR_TYPES.some((t) => t.value === d.donor_type) ? d.donor_type : f.donorType,
      barangay: f.barangay || d.barangay || '',
    }))
  }

  /* Saves a custom category (and its item) so it is available in every future entry and in Inventory */
  async function saveCustomCategory(categoryName, itemName, unit) {
    const safeName = categoryName.replace(/[%_]/g, '\\$&')
    let { data: cat } = await supabase
      .from('donation_categories')
      .select('id')
      .ilike('name', safeName)
      .maybeSingle()

    if (!cat) {
      const { data: created, error } = await supabase
        .from('donation_categories')
        .insert({ name: categoryName, is_active: true })
        .select('id')
        .single()
      if (error) return false
      cat = created
    } else {
      // Bring back a category that was hidden by the Remove action.
      await supabase.from('donation_categories').update({ is_active: true }).eq('id', cat.id)
    }

    if (itemName) {
      const { error } = await supabase
        .from('donation_items')
        .insert({ category_id: cat.id, name: itemName, unit: unit || null })
      if (error?.code === '23505') {
        // Item already exists — make sure a previously hidden one becomes visible again.
        const safeItem = itemName.replace(/[%_]/g, '\\$&')
        await supabase
          .from('donation_items')
          .update({ is_active: true })
          .eq('category_id', cat.id)
          .ilike('name', safeItem)
      } else if (error) {
        return false
      }
    }
    return true
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setStatus('saving')
    setSavedNote('')

    // The staff name must be verified once before this account can record.
    if (myIdentity && !myIdentity.fullName) {
      setStatus('error')
      setSavedNote('Set your verified staff name in Staff profile before recording a donation.')
      return
    }

    // Donations only ADD stock, so reject negative, zero, and decimal amounts.
    const quantity = positiveWholeNumber(form.quantity)
    if (quantity == null) {
      setStatus('error')
      setSavedNote('Quantity/Amount must be a whole number greater than 0. Negative values and decimals are not allowed.')
      return
    }

    // Blood/health donations are sensitive personal information (RA 10173):
    // never record them without the donor's explicit consent.
    if (isBloodDonation && !form.privacyConsent) {
      setStatus('error')
      setSavedNote('Blood donation records need the donor’s consent. Tick the Data Privacy Act consent box before recording.')
      return
    }

    // Resolve the final category name (typed one is matched to an existing one, ignoring case)
    let finalCategory = form.category
    if (isNewCategory) {
      const typed = form.customCategory.trim()
      if (typed.length < 2) {
        setStatus('error')
        return
      }
      finalCategory = Object.keys(allCategories).find((c) => c.toLowerCase() === typed.toLowerCase()) || typed
    }

    // Prefer the donor picked from suggestions; otherwise look the email up
    let donorId = matchedDonor?.id ?? null
    if (!donorId && form.donorEmail.trim()) {
      const { data: donor } = await supabase
        .from('profiles')
        .select('id, archived_at')
        .eq('email', form.donorEmail.trim())
        .single()
      donorId = donor && !donor.archived_at ? donor.id : null
    }

    const finalItem = (form.item === OTHER ? form.customItem : form.item).trim()
    const suggested = suggestUnit(finalCategory, form.item, form.customItem)
    const unit = form.unit.trim() || suggested

    // Do not confirm an impossible pair such as a house measured in mL.
    if (unitMismatch(suggested, unit)) {
      setStatus('error')
      setSavedNote(`“${unit}” does not match “${finalItem}”. The suggested unit is “${suggested}”. Choose a matching unit.`)
      return
    }

    const row = {
      donor_id: donorId,
      donor_name: form.donorName,
      category: finalCategory,
      item: finalItem,
      quantity,
      unit,
      barangay: form.barangay,
      donor_type: form.donorType,
      recorded_by: form.recordedBy,
      description: form.description,
      is_private: form.isPrivate,
      expiration_date: canExpire ? (form.expirationDate || null) : null,
      donation_date: form.donationDate || null,
      status: 'confirmed',
    }

    // Saves right away when online; otherwise keeps it on this device and uploads later
    const { error, queued } = await submitDonation({ row, donorEmail: form.donorEmail.trim() })

    setStatus(error ? 'error' : queued ? 'queued' : 'success')
    if (error) {
      const message = String(error.message || '')
      setSavedNote(
        error.code === '42703' || /column/i.test(message)
          ? /donation_date/i.test(message)
            ? 'The database needs the donation date column. Run supabase/migrations/20261222_donation_date.sql in the Supabase SQL Editor.'
            : 'The database needs the donation expiry column. Run supabase/migrations/20261205_donation_expiration_date.sql in the Supabase SQL Editor.'
          : message || 'Could not save — please check the fields and try again.'
      )
    }
    if (!error) {
      // Keep newly typed categories AND items for next time. A new item can be
      // added under a built-in category too (via "Other (specify)"), so don't
      // limit this to custom categories only. The donation is already saved,
      // so a failure here never blocks it.
      const isBrandNewCategory =
        isNewCategory &&
        !Object.keys(allCategories).some((c) => c.toLowerCase() === finalCategory.toLowerCase())
      const knownItems = allCategories[finalCategory] || []
      const isNewItem =
        Boolean(finalItem) &&
        !knownItems.some((name) => name.toLowerCase() === finalItem.toLowerCase())
      const shouldPersist = !queued && (isBrandNewCategory || isNewItem)

      if (shouldPersist) {
        const ok = await saveCustomCategory(finalCategory, finalItem, unit)
        if (ok) {
          await reloadCategories()
          setSavedNote(
            isBrandNewCategory
              ? `"${finalCategory}" was added as a new category.`
              : `"${finalItem}" was added to ${finalCategory}.`
          )
        } else {
          setSavedNote(
            isBrandNewCategory
              ? 'Donation saved, but the new category could not be stored for future use.'
              : 'Donation saved, but the new item could not be stored for future use.'
          )
        }
      }

      setUnitTouched(false)
      setForm({
        donorName: '',
        donorEmail: '',
        category: '',
        customCategory: '',
        item: '',
        customItem: '',
        quantity: '',
        unit: 'kg',
        barangay: '',
        donorType: 'non-government',
        recordedBy: form.recordedBy, // keep staff name filled in for the next entry
        description: '',
        isPrivate: false,
        expirationDate: '',
        donationDate: todayInput(),
        privacyConsent: false,
      })
      if (!queued) loadDonations()
      loadInventory() // saved stock changes the priority list right away
    }
  }

  // Custom categories (added with “Other (specify)”), plus built-in categories
  // that only got custom items. Built-in rows with no custom items are hidden.
  const manageableCategories = customCategories.filter(
    (cat) => !CATEGORIES[cat.name] || (cat.donation_items || []).length > 0
  )

  // The category/item currently chosen, when it is a removable custom one.
  const selectedCustomCategory = customCategories.find(
    (cat) => cat.name === form.category && !CATEGORIES[cat.name]
  )
  const selectedCustomItem = (() => {
    if (!form.category || !form.item || form.item === OTHER) return null
    if ((CATEGORIES[form.category] || []).includes(form.item)) return null
    const cat = customCategories.find((c) => c.name === form.category)
    const item = (cat?.donation_items || []).find((i) => i.name === form.item)
    return cat && item ? { cat, item } : null
  })()

  const cashItemName = (form.item === OTHER ? form.customItem : form.item) || ''
  const isCash =
    /cash|pera|php/i.test(cashItemName) ||
    /cash/i.test(isNewCategory ? form.customCategory : form.category)

  /* Blood and health-related records are "sensitive personal information"
     under the Data Privacy Act (RA 10173), so they need explicit consent.
     "Blood pressure monitors" is equipment, not a blood donation. */
  const privacyItemName = (form.item === OTHER ? form.customItem : form.item) || ''
  const isBloodDonation =
    /blood(?!\s*pressure)|dugo|plasma|platelet|packed red|whole blood/i.test(privacyItemName) ||
    /blood(?!\s*pressure)|dugo/i.test(isNewCategory ? form.customCategory : form.category)

  return (
    <>
      {/* ── Header ── */}
      <PageBanner
        title="Donations"
        description="Record donations for donors, including guests. Add the expiry date here so Inventory stays correct. To edit or archive an entry, open it from Inventory."
        icon={
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
          </svg>
        }
        className="mb-4"
      />

      {myIdentity && !myIdentity.fullName && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600 shadow-sm">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink">Verify your staff name first</p>
            <p className="text-xs text-muted">
              This name will appear in “Recorded by” for every donation you record. You only need to set it once.
            </p>
          </div>
          <Link
            to="/admin/staff-profile"
            className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600"
          >
            Set my name →
          </Link>
        </div>
      )}

      {myIdentity?.fullName && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-admin/15 bg-admin-light/70 px-4 py-2.5 text-xs text-admin-dark">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span>Recording as <b className="text-ink">{myIdentity.fullName}</b></span>
          {myIdentity.email && <span className="truncate text-faint">· {myIdentity.email}</span>}
          <Link to="/admin/staff-profile" className="ml-auto font-bold hover:underline">Edit</Link>
        </div>
      )}

      <Card className="overflow-hidden p-0">
      <form onSubmit={handleSubmit}>
        {/* ── Data Privacy Act notice ── */}
        <div className="flex items-start gap-3 border-b border-line-soft bg-line-soft/40 px-4 py-3 sm:px-6">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-admin-light text-admin">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-ink">Data Privacy Act (RA 10173)</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              Donor names, emails, and donation details are personal data. Record only what the MSWDO
              needs, keep it accurate, and share it only with authorized staff. Blood and health-related
              donations are <b className="text-ink">sensitive personal information</b> and need the donor’s explicit consent.
            </p>
          </div>
        </div>

        {/* ── 1. Donor ── */}
        <SectionCard step="1" title="Who donated?" hint="Registered donors show up as you type, so the donation lands on their dashboard.">
          <div className="sm:col-span-2">
            <DonorSuggestInput
              label="Donor name"
              required
              placeholder="Start typing — registered donors will show up"
              value={form.donorName}
              onChange={(v) => update('donorName', v)}
              onPick={pickDonor}
              donors={donors}
            />
          </div>

          <div className="sm:col-span-2">
            <DonorSuggestInput
              label="Donor email (optional — links to their dashboard)"
              type="email"
              placeholder="e.g. name@email.com"
              value={form.donorEmail}
              onChange={(v) => update('donorEmail', v)}
              onPick={pickDonor}
              donors={donors}
            />

            {matchedDonor && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border-2 border-donor-dark/30 bg-donor-light px-3 py-2.5">
                <Avatar name={donorDisplayName(matchedDonor)} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-donor-dark">
                    ✓ Registered donor — this donation will appear on their dashboard
                  </div>
                  <div className="truncate text-[11px] text-muted">
                    {donorDisplayName(matchedDonor)} · {matchedDonor.email}
                  </div>
                </div>
                <div className="shrink-0 text-right text-[11px] text-muted">
                  <div className="font-bold text-donor-dark">
                    {donorHistory.length} previous donation{donorHistory.length === 1 ? '' : 's'}
                  </div>
                  {donorHistory[0]?.created_at && (
                    <div>Last donation: {new Date(donorHistory[0].created_at).toLocaleDateString()}</div>
                  )}
                </div>
              </div>
            )}

            {!matchedDonor && !form.donorEmail.trim() && form.donorName.trim().length > 1 && (
              <div className="mt-3 rounded-xl bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
                Not linked to a donor account yet. Pick the donor from the suggestions or enter their email,
                otherwise this donation won't show on their dashboard.
              </div>
            )}

            {!matchedDonor && form.donorEmail.includes('@') && (
              <div className="mt-3 rounded-xl bg-warn-bg px-3 py-2 text-[11px] text-warn-text">
                No registered account uses this email. The donation will still be recorded, but it won't be linked to a donor dashboard.
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">Donor type</label>
            <select
              required
              value={form.donorType}
              onChange={(e) => update('donorType', e.target.value)}
              className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            >
              {DONOR_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-faint">{DONOR_TYPE_HINTS[form.donorType]}</p>
          </div>

          <label className="flex cursor-pointer items-center gap-3 self-start rounded-xl border-2 border-line bg-white px-4 py-3 text-sm text-ink transition hover:border-admin sm:mt-6">
            <input
              type="checkbox"
              checked={form.isPrivate}
              onChange={(e) => update('isPrivate', e.target.checked)}
              className="h-4 w-4"
            />
            <span>
              <span className="block text-xs font-bold">Keep donor private</span>
              <span className="block text-[11px] text-faint">Hidden from the public feed</span>
            </span>
          </label>
        </SectionCard>

        {/* ── 2. What was donated ── */}
        <SectionCard step="2" title="What was donated?" hint="The unit is suggested from the item. Change it if needed.">
          {/* Priority list: low / no stock items to ask the donor for first. */}
          <div className="sm:col-span-2">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-ink">Priority items to donate</p>
                <p className="text-[11px] text-faint">Out of stock or {LOW_STOCK_THRESHOLD} or fewer on hand. Tap one to fill this form.</p>
              </div>
              {priorityItems.length > 0 && (
                <span className="rounded-full bg-warn-bg px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-warn-text">
                  {priorityItems.length} need attention
                </span>
              )}
            </div>
            {priorityItems.length === 0 ? (
              <p className="text-[11px] text-faint">No urgent stock gaps right now.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {priorityItems.slice(0, 8).map((row) => {
                  const out = Number(row.quantity_on_hand) <= 0
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => pickPriorityItem(row)}
                      title={`${row.item} · ${row.category || 'Uncategorized'}`}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold transition hover:-translate-y-0.5 ${
                        out
                          ? 'border-admin/20 bg-admin-light text-admin-dark'
                          : 'border-warn-border bg-warn-bg text-warn-text'
                      }`}
                    >
                      <span className="max-w-[160px] truncate">{row.item}</span>
                      <span className="font-semibold opacity-80">
                        {out ? 'No stock' : `${row.quantity_on_hand} ${row.unit || ''} left`}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
            {priorityItems.length > 8 && (
              <p className="mt-2 text-[11px] text-faint">+{priorityItems.length - 8} more in Inventory.</p>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-ink">Category</label>
              {selectedCustomCategory && (
                <button
                  type="button"
                  onClick={() => removeCustomCategory(selectedCustomCategory)}
                  disabled={removingKey === selectedCustomCategory.id || !selectedCustomCategory.id}
                  title="Remove this custom category"
                  className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                >
                  <span aria-hidden="true">✕</span> Remove
                </button>
              )}
            </div>
            <select
              required
              value={form.category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            >
              <option value="" disabled>Select category</option>
              {Object.keys(allCategories).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value={OTHER_CATEGORY}>+ {OTHER_CATEGORY}</option>
            </select>
          </div>

          {isNewCategory ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-ink">New category name</label>
                <button
                  type="button"
                  onClick={() => { handleCategoryChange(''); setManageNote('') }}
                  title="Cancel adding a new category"
                  className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600 transition hover:bg-red-100"
                >
                  <span aria-hidden="true">✕</span> Cancel
                </button>
              </div>
              <input
                required
                placeholder="e.g. Cash Assistance"
                value={form.customCategory}
                onChange={(e) => update('customCategory', e.target.value)}
                className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
              />
            </div>
          ) : (
            <div id="donation-item-field">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-ink">Item</label>
                {selectedCustomItem && (
                  <button
                    type="button"
                    onClick={() => removeCustomItem(selectedCustomItem.cat, selectedCustomItem.item)}
                    disabled={removingKey === selectedCustomItem.item.id || !selectedCustomItem.item.id}
                    title="Remove this custom item"
                    className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                  >
                    <span aria-hidden="true">✕</span> Remove
                  </button>
                )}
              </div>
              <select
                required
                value={form.item}
                disabled={!form.category}
                onChange={(e) => handleItemChange(e.target.value)}
                className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10 disabled:bg-line-soft disabled:text-faint"
              >
                <option value="" disabled>{form.category ? 'Select item' : 'Pick a category first'}</option>
                {(form.category ? [...(allCategories[form.category] || []), OTHER] : []).map((i) => (
                  <option key={i} value={i}>
                    {i === OTHER ? i : optionLabel(form.category, i)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.item === OTHER && (
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-ink">
                  {isNewCategory ? 'Item name (first item in this new category)' : 'Specify item name'}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (isNewCategory) update('customItem', '')
                    else handleItemChange('')
                  }}
                  title={isNewCategory ? 'Clear the item name' : 'Cancel this custom item'}
                  className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600 transition hover:bg-red-100"
                >
                  <span aria-hidden="true">✕</span> {isNewCategory ? 'Clear' : 'Cancel'}
                </button>
              </div>
              <input
                required
                placeholder={isNewCategory ? 'e.g. Cash' : 'Type the item name'}
                value={form.customItem}
                onChange={(e) => handleCustomItemChange(e.target.value)}
                className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
              />
              {isNewCategory && (
                <p className="mt-1 text-xs text-faint">
                  This category and item are saved permanently, so they appear in the dropdown next time and in Inventory.
                </p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">{isCash ? 'Amount' : 'Quantity'}</label>
            <input
              required
              type="text"
              inputMode="numeric"
              placeholder={isCash ? 'e.g. 1000' : 'e.g. 20'}
              value={form.quantity}
              onChange={(e) => update('quantity', onlyDigits(e.target.value))}
              className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            />
            <p className="mt-1 text-[11px] text-faint">Whole numbers only — no minus sign or decimals.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">Unit</label>
            <UnitField
              required
              value={form.unit}
              suggested={suggestedUnit}
              onChange={(v) => {
                setUnitTouched(true)
                update('unit', v)
              }}
              className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            />
            {form.item && suggestedUnit && form.unit === suggestedUnit && (
              <p className="mt-1 text-xs text-faint">✨ Unit suggested from the item.</p>
            )}
            {form.item && suggestedUnit && unitMismatch(suggestedUnit, form.unit) && (
              <p className="mt-1 text-xs font-semibold text-warn-text">
                “{form.unit}” doesn’t match this item. Use “{suggestedUnit}” or another matching unit.
              </p>
            )}
            {form.item && suggestedUnit && form.unit !== suggestedUnit && (
              <button
                type="button"
                onClick={() => {
                  setUnitTouched(false)
                  update('unit', suggestedUnit)
                }}
                className="mt-1 text-xs font-semibold text-admin-dark hover:underline"
              >
                Suggested: {suggestedUnit}. Tap to use it
              </button>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">Date given</label>
            <input
              type="date"
              value={form.donationDate}
              onChange={(e) => update('donationDate', e.target.value)}
              className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            />
            <p className="mt-1 text-[11px] text-faint">
              When the donation was actually given. Defaults to today.
            </p>
          </div>

          {canExpire && (
            <div>
              <label className="mb-1.5 block text-xs font-bold text-ink">
                Expiration date <span className="font-normal text-faint">(optional)</span>
              </label>
              <input
                type="date"
                value={form.expirationDate}
                onChange={(e) => update('expirationDate', e.target.value)}
                className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
              />
              <p className="mt-1 text-[11px] text-faint">
                Copied to Inventory when this donation is saved, so the expiry date is correct.
              </p>
            </div>
          )}

          {manageableCategories.length > 0 && (
            <details className="sm:col-span-2 rounded-xl border border-line-soft bg-line-soft/30 px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-bold text-admin-dark">
                Manage custom categories &amp; items ({manageableCategories.length})
              </summary>
              <p className="mt-1 text-[11px] text-faint">
                These were added with “Other (specify)”. Built-in categories and items stay permanent.
              </p>

              <div className="mt-2 space-y-2">
                {manageableCategories.map((cat) => {
                  const builtIn = Boolean(CATEGORIES[cat.name])
                  const items = cat.donation_items || []
                  return (
                    <div key={cat.id || cat.name} className="rounded-lg border border-line-soft bg-white p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="truncate text-xs font-bold text-ink">{cat.name}</span>
                          {builtIn && (
                            <span className="ml-1.5 rounded bg-line-soft px-1.5 py-0.5 text-[10px] font-semibold text-faint">
                              built-in
                            </span>
                          )}
                        </div>
                        {!builtIn && (
                          <button
                            type="button"
                            onClick={() => removeCustomCategory(cat)}
                            disabled={removingKey === cat.id || !cat.id}
                            className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                          >
                            {removingKey === cat.id ? 'Removing…' : 'Remove category'}
                          </button>
                        )}
                      </div>

                      {items.length > 0 && (
                        <ul className="mt-1.5 space-y-1 border-t border-line-soft pt-1.5">
                          {items.map((item) => (
                            <li key={item.id || item.name} className="flex items-center justify-between gap-2 pl-1 text-[11px] text-muted">
                              <span className="truncate">
                                {item.name}{item.unit ? ` · ${item.unit}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeCustomItem(cat, item)}
                                disabled={removingKey === item.id || !item.id}
                                className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                              >
                                {removingKey === item.id ? 'Removing…' : 'Remove item'}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })}
              </div>

              {manageNote && (
                <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-admin-dark">
                  {manageNote}
                </p>
              )}
            </details>
          )}
        </SectionCard>

        {/* ── 3. Where from + who recorded ── */}
        <SectionCard step="3" title="Where from & who recorded it" hint="Where the donation came from — any barangay or place — and the staff member entering it.">
          <div className="sm:col-span-2">
            <BarangaySuggestInput
              label="Barangay / place"
              required
              value={form.barangay}
              onChange={(v) => update('barangay', v)}
              extraSuggestions={knownDonationPlaces}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-ink">Recorded by (verified staff)</label>
            <select
              required
              value={form.recordedBy}
              onChange={(e) => update('recordedBy', e.target.value)}
              className="w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            >
              <option value="">Select a verified staff member</option>
              {staff.map((s) => (
                <option key={s.id} value={staffDisplayName(s)}>
                  {staffDisplayName(s)}{s.id === currentStaffId ? ' (you)' : ''}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-faint">
              {selectedStaff
                ? `✓ Verified staff account${selectedStaff.email ? ` · ${selectedStaff.email}` : ''}`
                : 'Only verified MSWDO staff accounts can be chosen. Names are never typed freely.'}
            </p>
            {staff.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] font-semibold text-admin-dark">
                  View {staff.length} verified staff account{staff.length === 1 ? '' : 's'}
                </summary>
                <ul className="mt-1.5 space-y-1 rounded-lg border border-line-soft bg-line-soft/30 p-2">
                  {staff.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-semibold text-ink">{staffDisplayName(s)}</span>
                      <span className="shrink-0 truncate font-mono text-[10px] text-faint">
                        {s.email || `ID ${String(s.id).slice(0, 8)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {staff.length === 0 && (
              <p className="mt-1 text-[11px] font-semibold text-admin">
                No verified staff accounts were found. Ask the system administrator to register staff first.
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-soft bg-line-soft/40 px-3 py-2">
              <p className="text-[11px] text-muted">
                {myIdentity?.fullName
                  ? <>Your verified name: <span className="font-bold text-ink">{myIdentity.fullName}</span></>
                  : 'Set your staff name once so it auto-fills here every time.'}
              </p>
              <Link to="/admin/staff-profile" className="text-[11px] font-bold text-admin-dark hover:underline">
                {myIdentity?.fullName ? 'Manage staff profile →' : 'Set up staff profile →'}
              </Link>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-bold text-ink">
              Description / notes <span className="font-normal text-faint">(optional)</span>
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Brand new, unopened. Expiry date December 2026. Donated for the Sitio Kahusayan families."
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
              className="w-full resize-none rounded-xl border-2 border-line bg-white px-4 py-3 text-sm outline-none transition focus:border-admin focus:ring-4 focus:ring-admin/10"
            />
          </div>
        </SectionCard>

        {/* ── Data privacy consent (blood / health donations) ── */}
        {isBloodDonation && (
          <div className="border-t border-line-soft bg-amber-50 px-4 py-4 sm:px-6">
            <p className="text-xs font-bold text-ink">Blood donation · sensitive personal information</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Health information is sensitive personal information under RA 10173. Record it only with
              the donor’s explicit consent, and never put blood type, diagnosis, or donor identity in the
              public description or news.
            </p>
            <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={form.privacyConsent}
                onChange={(e) => update('privacyConsent', e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                <b>Donor consent obtained.</b> The donor was informed how their data will be used and agreed to it.
              </span>
            </label>
          </div>
        )}

        {/* ── Submit ── */}
        <div className="flex flex-wrap items-center gap-4 bg-line-soft/30 px-4 py-5 sm:px-6">
          <Button
            type="submit"
            variant="admin"
            disabled={status === 'saving' || (myIdentity !== null && !myIdentity.fullName)}
            className="sm:max-w-xs"
          >
            {status === 'saving' ? 'Saving…' : 'Record donation'}
          </Button>

          {status === 'success' && (
            <p className="text-sm font-semibold text-donor-dark">✓ Donation recorded. {savedNote}</p>
          )}
          {status === 'queued' && (
            <p className="text-sm font-semibold text-warn-text">
              Saved on this device. It will upload automatically when the signal returns.
            </p>
          )}
          {status === 'error' && (
            <p className="text-sm font-semibold text-admin">
              {savedNote || 'Could not save — please check the fields and try again.'}
            </p>
          )}
        </div>
      </form>
      </Card>
    </>
  )
}