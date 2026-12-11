// Shared barangay-name matching used by the map and the reports.
// Barangay names are typed freely ("Alae", "Brgy. Alae", "Sto. Niño"), so both
// the official list and stored values are normalised before comparing.

export function normalizeBarangayName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(brgy|barangay)\b\.?/g, ' ')
    // Common short forms: "Sto. Niño" is the same barangay as "Santo Niño".
    .replace(/\bsto\b/g, 'santo')
    .replace(/\bsta\b/g, 'santa')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// Placeholders that mean "no barangay was recorded", not a barangay name.
const UNSPECIFIED_KEYS = new Set([
  '', 'unspecified', 'unknown', 'none', 'n a', 'na',
  'not specified', 'no barangay', 'no barangay recorded',
])

export function isUnspecifiedBarangay(value) {
  return UNSPECIFIED_KEYS.has(normalizeBarangayName(value))
}

/**
 * Look up a household's barangay from the beneficiary registry, by household id
 * first and then by household-head name. Used when a distribution row was saved
 * before the household had a barangay on file.
 */
export function createHouseholdBarangayLookup(beneficiaries = []) {
  const byId = new Map()
  const byName = new Map()
  // "Gabaran, Diana Rose, C" and "Diana Rose C. Gabaran" are the same person.
  // Sorting the name words (ignoring middle initials) matches both orders.
  const tokenKey = (name) =>
    normalizeBarangayName(name)
      .split(' ')
      .filter((word) => word.length > 1)
      .sort()
      .join(' ')
  const byTokens = new Map()

  beneficiaries.forEach((b) => {
    const barangay = String(b?.barangay || '').trim()
    if (!barangay) return
    if (b?.id != null) byId.set(String(b.id), barangay)
    ;[b?.household_head, b?.full_name].forEach((name) => {
      const key = normalizeBarangayName(name)
      if (key && !byName.has(key)) byName.set(key, barangay)
      const tokens = tokenKey(name)
      if (tokens && !byTokens.has(tokens)) byTokens.set(tokens, barangay)
    })
  })

  return function householdBarangay(row) {
    if (!row) return ''
    if (row.household_id != null && byId.has(String(row.household_id))) {
      return byId.get(String(row.household_id))
    }
    return (
      byName.get(normalizeBarangayName(row.household_head)) ||
      byTokens.get(tokenKey(row.household_head)) ||
      ''
    )
  }
}

/**
 * The barangay to report for a distribution row: what the row recorded, unless
 * that is blank or a placeholder such as "Unspecified", in which case fall back
 * to the household profile (which may have been filled in later).
 */
export function resolveDistributionBarangay(row, householdLookup) {
  const raw = String(row?.barangay || '').trim()
  if (raw && !isUnspecifiedBarangay(raw)) return raw
  const fromHousehold = householdLookup ? householdLookup(row) : ''
  return String(fromHousehold || '').trim() || raw
}
