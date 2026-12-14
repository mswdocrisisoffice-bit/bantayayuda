// Shared expiry helpers. Inventory stores one optional expiration_date per
// item; everything that shows "expiring soon" uses the same 30-day window.
export const EXPIRY_WARNING_DAYS = 30

/* Parse a date-only value from Supabase as a local date (not UTC midnight). */
function toLocalDate(value) {
  const text = String(value || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const date = new Date(`${text}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatExpiry(value) {
  const date = toLocalDate(value)
  if (!date) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/* days < 0 = expired, 0 = today, ≤30 = expiring soon. */
export function expiryInfo(value, now = new Date()) {
  const date = toLocalDate(value)
  if (!date) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((date - today) / 86400000)
  const expired = days < 0
  const soon = days <= EXPIRY_WARNING_DAYS
  return {
    date,
    days,
    expired,
    soon,
    urgent: expired || soon,
    label: expired
      ? `Expired ${formatExpiry(value)}`
      : days === 0
        ? 'Expires today'
        : `Expires ${formatExpiry(value)}`,
  }
}

/* Things that do not spoil: equipment, clothing, shelter, tools, school items. */
const NON_EXPIRING = /wheelchair|crutch|splint|monitor|tweezers|scissors|thermometer|stethoscope|toothbrush|clothing|shirt|pants|dress|blanket|towel|linen|mattress|tent|tarpaulin|tool|hammer|nail|rope|backpack|calculator|ruler|stuffed|toy|board game|notebook|paper|pencil|pen|crayon|marker/i

/* Things that normally carry an expiry or best-before date. */
const PERISHABLE = /food|fruit|vegetable|rice|pasta|oats|lentil|bean|flour|nut|milk|formula|baby food|cereal|granola|peanut butter|cracker|bread|meat|fish|egg|oil|sauce|vinegar|sugar|salt|water|juice|canned|sardine|tuna|chicken|blood|plasma|platelet|medicine|tablet|capsule|syrup|antibiotic|pain reliever|antacid|rehydration|wipe|sanitizer|mask|glove|diaper|pad|tampon|soap|shampoo|toothpaste|batteries?/i

/**
 * True when an item can expire, so the donation form only asks for an
 * expiration date for perishables (food, fruit, medicine, hygiene, blood …).
 * Unknown custom items default to the category.
 */
export function itemCanExpire(category, item) {
  const text = `${category || ''} ${item || ''}`
  if (NON_EXPIRING.test(text)) return false
  if (PERISHABLE.test(text)) return true
  return ['Food & Nutrition', 'Medical & Health Supplies', 'Hygiene & Personal Care'].includes(
    String(category || '')
  )
}

/* Expired first, then the nearest expiry date. */
export function byExpiryUrgency(a, b) {
  const ai = expiryInfo(a.expiration_date)
  const bi = expiryInfo(b.expiration_date)
  if (!ai) return bi ? 1 : 0
  if (!bi) return -1
  return ai.days - bi.days
}
