import { supabase } from './supabase.js'

/** Admin-configurable limit on how many aid records a household may receive. */
export const AID_LIMIT_PERIODS = [
  { value: 'lifetime', label: 'Lifetime (all aid)' },
  { value: 'year', label: 'Per year' },
  { value: 'month', label: 'Per month' },
]

export const DEFAULT_AID_LIMIT_SETTINGS = Object.freeze({
  max_aid_per_beneficiary: null,
  limit_period: 'lifetime',
})

export async function loadAidLimitSettings() {
  const { data, error } = await supabase
    .from('aid_limit_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle()

  if (error) {
    return { settings: { ...DEFAULT_AID_LIMIT_SETTINGS }, error }
  }
  return {
    settings: { ...DEFAULT_AID_LIMIT_SETTINGS, ...(data || {}) },
    error: null,
  }
}

export function aidLimitPeriodStart(period, now = new Date()) {
  if (period === 'year') return new Date(now.getFullYear(), 0, 1)
  if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1)
  return null
}

/**
 * Rows that occupy an aid slot: confirmed, non-archived assignments plus
 * released aid inside the configured period. Mirrors beneficiary_aid_used().
 */
export function aidRowsCounted(rows, period = 'lifetime', now = new Date()) {
  const from = aidLimitPeriodStart(period, now)
  return (rows || []).filter((row) => {
    if (!row || row.archived_at) return false
    if (String(row.status || 'confirmed') !== 'confirmed') return false
    if (!row.released_at) return true
    return !from || new Date(row.released_at) >= from
  })
}

export function aidLimitForHousehold(household, settings) {
  const override = household?.aid_limit_override
  if (override !== null && override !== undefined && override !== '') {
    const value = Number(override)
    return Number.isInteger(value) && value >= 1 ? value : null
  }

  const max = settings?.max_aid_per_beneficiary
  if (max === null || max === undefined || max === '') return null
  const value = Number(max)
  return Number.isInteger(value) && value >= 1 ? value : null
}

export function aidLimitState(household, rows, settings, now = new Date()) {
  const period = settings?.limit_period || 'lifetime'
  const limit = aidLimitForHousehold(household, settings)
  const used = aidRowsCounted(rows, period, now).length
  return {
    period,
    limit,
    used,
    remaining: limit == null ? null : Math.max(limit - used, 0),
    reached: limit != null && used >= limit,
    custom: household?.aid_limit_override != null && household?.aid_limit_override !== '',
  }
}

export function aidLimitPeriodLabel(period) {
  return AID_LIMIT_PERIODS.find((p) => p.value === period)?.label || 'Lifetime (all aid)'
}

export function aidLimitSummary(state) {
  if (!state || state.limit == null) return 'No aid limit'
  return `${state.used} of ${state.limit} aid${state.limit === 1 ? '' : 's'} used`
}
