import { useEffect, useMemo, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { supabase } from '../../lib/supabase.js'
import { getLocalUser } from '../../lib/offlineQueue.js'
import {
  AID_LIMIT_PERIODS,
  DEFAULT_AID_LIMIT_SETTINGS,
  aidLimitPeriodLabel,
  aidLimitState,
  loadAidLimitSettings,
} from '../../lib/aidLimits.js'

const MIGRATION = 'supabase/migrations/20261204_beneficiary_aid_limits.sql'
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
  limit: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="M9 15V9l3 3 3-3v6" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 3 3 5-6" /></>,
}

function parseLimit(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return { value: null, error: '' }
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) {
    return { value: null, error: 'Enter a whole number from 1, or leave it blank for no limit.' }
  }
  return { value: number, error: '' }
}

function limitLabel(settings) {
  return settings?.max_aid_per_beneficiary == null
    ? 'No limit'
    : `${settings.max_aid_per_beneficiary} per ${settings.limit_period === 'month' ? 'month' : settings.limit_period === 'year' ? 'year' : 'lifetime'}`
}

function barangayKey(household) {
  return String(household?.barangay || '').trim() || 'Unspecified'
}

export default function AidLimitsTab() {
  const [settings, setSettings] = useState({ ...DEFAULT_AID_LIMIT_SETTINGS })
  const [maxInput, setMaxInput] = useState('')
  const [period, setPeriod] = useState('lifetime')
  const [households, setHouseholds] = useState([])
  const [distributions, setDistributions] = useState([])
  const [overrides, setOverrides] = useState({})
  const [search, setSearch] = useState('')
  const [barangayFilter, setBarangayFilter] = useState('all')
  const [adminId, setAdminId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingHousehold, setSavingHousehold] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [setupNeeded, setSetupNeeded] = useState(false)

  async function load(showSpinner = false) {
    if (showSpinner) setLoading(true)
    setError('')
    const [limitResult, householdsRes, distributionsRes, user] = await Promise.all([
      loadAidLimitSettings(),
      supabase
        .from('beneficiaries')
        .select('id, household_head, barangay, status, verification_status, aid_limit_override, created_at')
        .neq('status', 'archived')
        .order('household_head'),
      supabase
        .from('distributions')
        .select('id, household_id, status, released_at, archived_at, created_at')
        .eq('status', 'confirmed')
        .is('archived_at', null),
      getLocalUser(),
    ])

    let householdRows = householdsRes.data || []
    let householdError = householdsRes.error
    let limitsMissing = !!limitResult.error
    if (householdError && /aid_limit_override/i.test(householdError.message || '')) {
      // The page still opens before the migration is run, with a setup notice.
      const retry = await supabase
        .from('beneficiaries')
        .select('id, household_head, barangay, status, verification_status, created_at')
        .neq('status', 'archived')
        .order('household_head')
      householdRows = retry.data || []
      householdError = retry.error
      limitsMissing = true
    }

    if (householdError || distributionsRes.error) {
      setError(
        householdError?.message ||
          distributionsRes.error?.message ||
          'Could not load households and aid records.'
      )
      setLoading(false)
      return
    }

    setSettings(limitResult.settings)
    setMaxInput(
      limitResult.settings.max_aid_per_beneficiary == null
        ? ''
        : String(limitResult.settings.max_aid_per_beneficiary)
    )
    setPeriod(limitResult.settings.limit_period || 'lifetime')
    setHouseholds(householdRows)
    setDistributions(distributionsRes.data || [])
    setOverrides(
      Object.fromEntries(
        householdRows.map((h) => [
          h.id,
          h.aid_limit_override == null ? '' : String(h.aid_limit_override),
        ])
      )
    )
    setAdminId(user?.id || null)
    setSetupNeeded(limitsMissing)
    setLoading(false)
  }

  useEffect(() => {
    load(true)
  }, [])

  const distByHousehold = useMemo(
    () =>
      distributions.reduce((acc, row) => {
        if (!row.household_id) return acc
        if (!acc[row.household_id]) acc[row.household_id] = []
        acc[row.household_id].push(row)
        return acc
      }, {}),
    [distributions]
  )

  const householdStates = useMemo(
    () =>
      households.map((h) => ({
        household: h,
        state: aidLimitState(h, distByHousehold[h.id] || [], settings),
      })),
    [households, distByHousehold, settings]
  )

  const counts = useMemo(
    () => ({
      total: householdStates.length,
      limited: householdStates.filter((r) => r.state.limit != null).length,
      reached: householdStates.filter((r) => r.state.reached).length,
      custom: householdStates.filter((r) => r.state.custom).length,
    }),
    [householdStates]
  )

  const barangayCounts = useMemo(() => {
    const map = new Map()
    householdStates.forEach(({ household }) => {
      const key = barangayKey(household)
      map.set(key, (map.get(key) || 0) + 1)
    })
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [householdStates])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return householdStates.filter(({ household: h }) => {
      if (barangayFilter !== 'all' && barangayKey(h) !== barangayFilter) return false
      if (!q) return true
      return [h.household_head, h.barangay].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    })
  }, [householdStates, search, barangayFilter])

  // Keep the list grouped per barangay so limits are easy to compare.
  const grouped = useMemo(() => {
    const map = new Map()
    shown.forEach((row) => {
      const key = barangayKey(row.household)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(row)
    })
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([barangay, rows]) => ({ barangay, rows }))
  }, [shown])

  async function saveSettings() {
    const parsed = parseLimit(maxInput)
    if (parsed.error) {
      setError(parsed.error)
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    const nextSettings = {
      ...settings,
      max_aid_per_beneficiary: parsed.value,
      limit_period: period,
      updated_by: adminId,
      updated_at: new Date().toISOString(),
    }
    const { error: saveError } = await supabase
      .from('aid_limit_settings')
      .upsert({ id: true, ...nextSettings }, { onConflict: 'id' })
    setSaving(false)
    if (saveError) {
      setSetupNeeded(/relation|column|permission|policy/i.test(saveError.message || ''))
      setError(
        /relation|column|permission|policy/i.test(saveError.message || '')
          ? `The aid-limit table is not ready. Run ${MIGRATION} in the Supabase SQL Editor, then try again.`
          : saveError.message
      )
      return
    }
    setSettings(nextSettings)
    setNotice(
      parsed.value == null
        ? 'Global aid limit removed. Households follow no limit unless they have a custom limit.'
        : `Global aid limit saved: ${parsed.value} per ${
            period === 'month' ? 'month' : period === 'year' ? 'year' : 'lifetime'
          }.`
    )
  }

  async function saveHouseholdLimit(household, raw) {
    const parsed = parseLimit(raw)
    if (parsed.error) {
      setError(parsed.error)
      return
    }

    setSavingHousehold(household.id)
    setError('')
    setNotice('')
    const { error: saveError } = await supabase
      .from('beneficiaries')
      .update({ aid_limit_override: parsed.value })
      .eq('id', household.id)

    setSavingHousehold(null)
    if (saveError) {
      setError(
        /column|aid_limit_override/i.test(saveError.message || '')
          ? `The household override column is not ready. Run ${MIGRATION} in the Supabase SQL Editor, then try again.`
          : saveError.message
      )
      return
    }

    setHouseholds((rows) =>
      rows.map((h) => (h.id === household.id ? { ...h, aid_limit_override: parsed.value } : h))
    )
    setOverrides((current) => ({
      ...current,
      [household.id]: parsed.value == null ? '' : String(parsed.value),
    }))
    setNotice(
      parsed.value == null
        ? `${household.household_head || 'Household'} now follows the global limit.`
        : `${household.household_head || 'Household'} can receive ${parsed.value} aid${
            parsed.value === 1 ? '' : 's'
          } per ${settings.limit_period === 'month' ? 'month' : settings.limit_period === 'year' ? 'year' : 'lifetime'}.`
    )
  }

  return (
    <>
      <PageBanner
        title="Aid limits"
        description="Set how many times a household can receive aid. Checked when assigning and when releasing."
        icon={<Icon path={icons.limit} className="h-6 w-6 sm:h-7 sm:w-7" />}
        className="mb-4"
      />

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'Households', value: counts.total },
          { label: 'With a limit', value: counts.limited },
          { label: 'At the limit', value: counts.reached },
          { label: 'Custom limits', value: counts.custom },
        ].map((c) => (
          <Card key={c.label} className="p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-faint">{c.label}</div>
            <div className="mt-1 text-xl font-extrabold text-ink">{loading ? '…' : c.value}</div>
          </Card>
        ))}
      </div>

      {setupNeeded && (
        <div className="mb-3 rounded-lg border border-warn-text bg-warn-bg px-4 py-2.5 text-xs text-warn-text">
          <p className="font-bold">One-time database setup needed</p>
          <p className="mt-1 leading-relaxed">
            Run <span className="font-mono font-semibold">{MIGRATION}</span> in the Supabase SQL Editor,
            then reload this page.
          </p>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-warn-bg px-4 py-2.5 text-xs font-semibold text-warn-text">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-beneficiary-dark bg-beneficiary-light px-4 py-2.5 text-xs font-semibold text-beneficiary-dark">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss">✕</button>
        </div>
      )}

      <Card className="mb-4 p-4 sm:p-5">
        <div className="mb-3 border-b border-line-soft pb-3">
          <h2 className="text-sm font-bold text-ink">Default limit for every household</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-faint">
            Blank means no limit. Each QR reserves one slot; archived records free it again.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-ink">Maximum aid</span>
            <input
              value={maxInput}
              onChange={(e) => setMaxInput(e.target.value.replace(/[^0-9]/g, ''))}
              inputMode="numeric"
              placeholder="No limit"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-ink">Counted over</span>
            <select className={inputClass} value={period} onChange={(e) => setPeriod(e.target.value)}>
              {AID_LIMIT_PERIODS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={saveSettings}
            disabled={saving || loading}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white hover:bg-admin-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon path={icons.check} className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save global limit'}
          </button>
        </div>

        <div className="mt-3 rounded-lg border border-beneficiary-border bg-beneficiary-light/50 px-3 py-2 text-[11px] font-semibold text-beneficiary-dark">
          Current default: {limitLabel(settings)}. Households with a custom limit below follow their own
          number instead. Per-household overrides are saved separately.
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-line-soft pb-3">
          <div>
            <h2 className="text-sm font-bold text-ink">Household limits</h2>
            <p className="mt-1 text-[11px] text-faint">
              Used = assigned QRs + released aid this period. A custom value replaces the global limit.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <select
              value={barangayFilter}
              onChange={(e) => setBarangayFilter(e.target.value)}
              className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-muted outline-none transition hover:border-admin focus:border-admin focus:ring-2 focus:ring-admin/15"
            >
              <option value="all">All barangays · {households.length}</option>
              {barangayCounts.map(([barangay, count]) => (
                <option key={barangay} value={barangay}>
                  {barangay === 'Unspecified' ? 'Unspecified' : `Brgy. ${barangay}`} · {count}
                </option>
              ))}
            </select>
            <div className="relative w-full sm:w-64">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">
                <Icon path={icons.search} className="h-4 w-4" />
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search household or barangay"
                className="w-full rounded-lg border border-line bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-admin focus:ring-2 focus:ring-admin/15"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-faint">Loading households…</p>
        ) : shown.length === 0 ? (
          <p className="rounded-lg bg-line-soft/40 px-3 py-3 text-xs text-faint">No households match.</p>
        ) : (
          <div className="space-y-4">
            {grouped.map((group) => (
              <section key={group.barangay}>
                <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-line-soft pb-1">
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-admin-dark">
                    {group.barangay === 'Unspecified' ? 'Unspecified barangay' : `Brgy. ${group.barangay}`}
                  </h3>
                  <span className="rounded-full bg-admin-light px-2 py-0.5 text-[10px] font-bold text-admin-dark">
                    {group.rows.length} household{group.rows.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="space-y-2">
                  {group.rows.map(({ household: h, state }) => {
                    const input = overrides[h.id] ?? ''
                    const busy = savingHousehold === h.id
                    return (
                      <div key={h.id} className="rounded-xl border border-line-soft p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-ink">
                              {h.household_head || 'Unnamed household'}
                            </p>
                            <p className="text-[10px] text-faint">
                              {h.barangay ? `Brgy. ${h.barangay}` : 'No barangay'}
                              {h.status === 'deceased' ? ' · Deceased' : ''}
                              {state.custom ? ' · Custom limit' : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-[11px] font-bold text-ink">
                              {state.limit == null ? 'No limit' : `${state.used} / ${state.limit} used`}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                state.reached
                                  ? 'bg-admin-light text-admin-dark'
                                  : state.limit != null
                                    ? 'bg-donor-light text-donor-dark'
                                    : 'bg-line-soft text-muted'
                              }`}
                            >
                              {state.reached ? 'Limit reached' : state.limit == null ? 'Unlimited' : `${state.remaining} left`}
                            </span>
                          </div>
                        </div>

                        {state.limit != null && (
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line-soft">
                            <div
                              className={`h-full rounded-full ${state.reached ? 'bg-admin' : 'bg-donor'}`}
                              style={{ width: `${Math.min(100, Math.round((state.used / state.limit) * 100))}%` }}
                            />
                          </div>
                        )}

                        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                          <label className="block flex-1">
                            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">
                              Custom limit (blank follows global)
                            </span>
                            <input
                              value={input}
                              onChange={(e) =>
                                setOverrides((current) => ({
                                  ...current,
                                  [h.id]: e.target.value.replace(/[^0-9]/g, ''),
                                }))
                              }
                              inputMode="numeric"
                              placeholder={`Global: ${settings.max_aid_per_beneficiary ?? 'No limit'}`}
                              className={inputClass}
                            />
                          </label>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => saveHouseholdLimit(h, input)}
                              disabled={busy}
                              className="rounded-lg bg-admin px-3 py-2 text-[11px] font-bold text-white hover:bg-admin-dark disabled:opacity-50"
                            >
                              {busy ? 'Saving…' : 'Save limit'}
                            </button>
                            {state.custom && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrides((current) => ({ ...current, [h.id]: '' }))
                                  saveHouseholdLimit(h, '')
                                }}
                                disabled={busy}
                                className="rounded-lg border border-line bg-white px-3 py-2 text-[11px] font-bold text-muted hover:border-admin disabled:opacity-50"
                              >
                                Use global
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-1.5 text-[10px] text-faint">
                          {state.limit == null
                            ? 'This household can receive aid without a limit.'
                            : `Counting aid over ${aidLimitPeriodLabel(state.period).toLowerCase()}: ${state.used} used, ${state.remaining} slot${state.remaining === 1 ? '' : 's'} remaining.`}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </Card>

      <p className="mt-4 text-[11px] text-faint">
        Example: 1 per month allows one aid this month. Lowering a limit below assigned QRs blocks
        release until extra QRs are archived or the limit is raised.
      </p>
    </>
  )
}
