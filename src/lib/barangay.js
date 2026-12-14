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

/* The 22 barangays of Manolo Fortich. Keep in step with BARANGAY_POSITIONS
   (the map needs coordinates, this list only needs names). */
export const OFFICIAL_BARANGAYS = [
  'Agusan Canyon', 'Alae', 'Dahilayan', 'Dalirig', 'Damilag', 'Diclum',
  'Guilang-guilang', 'Kalugmanan', 'Lindaban', 'Lingion', 'Lunocan', 'Maluko',
  'Mambatangan', 'Mampayag', 'Mantibugao', 'Minsuro', 'San Miguel', 'Sankanan',
  'Santiago', 'Santo Niño', 'Tankulan', 'Ticala',
]

/** True when the name belongs to one of Manolo Fortich's 22 barangays. */
export function isOfficialBarangay(value) {
  const key = normalizeBarangayName(value)
  if (!key) return false
  return OFFICIAL_BARANGAYS.some((name) => normalizeBarangayName(name) === key)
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

/* ── Aid coverage ────────────────────────────────────────────────────────────
   The map, the report charts and the dashboard card all classify barangays
   with the functions below, so their served / underserved / not-yet numbers
   can never disagree. */

// A distribution only counts as aid delivered once staff have approved it.
// "pending" rows are still just an assignment.
export const SERVED_DISTRIBUTION_STATUSES = new Set(['confirmed', 'completed', 'approved', 'distributed'])

export function isServedDistribution(row) {
  return SERVED_DISTRIBUTION_STATUSES.has(String(row?.status || 'confirmed').toLowerCase())
}

// One household can have several distribution rows (one per item), so rows are
// identified by household before counting who was served.
export function servedHouseholdKey(row) {
  return row?.household_id || row?.household_head || row?.contact_primary || row?.id || ''
}

/**
 * Classify the official barangays into served / underserved / notYet.
 *
 * Stats are keyed by `normalizeBarangayName(name)` and each entry can hold:
 *   households        registered households
 *   servedHouseholds  households that received aid
 *   distributedCount  distribution records released
 *
 * Served – every registered household got aid (or none are registered)
 * Underserved – aid reached the barangay, but households are still waiting
 * Not yet – no aid at all
 */
export function classifyBarangayCoverage(officialNames = [], statsByBarangay = {}) {
  const served = []
  const underserved = []
  const notYet = []

  officialNames.forEach((name) => {
    const s = statsByBarangay[normalizeBarangayName(name)] || {}
    const households = Number(s.households) || 0
    const servedHouseholds = Number(s.servedHouseholds) || 0
    const distributedCount = Number(s.distributedCount) || 0
    const isServed = servedHouseholds > 0 || distributedCount > 0

    if (!isServed) notYet.push(name)
    else if (households === 0 || servedHouseholds >= households) served.push(name)
    else underserved.push(name)
  })

  return { served, underserved, notYet }
}
