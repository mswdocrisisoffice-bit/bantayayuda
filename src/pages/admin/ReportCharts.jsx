import { useMemo, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'
import {
  classifyBarangayCoverage,
  createHouseholdBarangayLookup,
  isServedDistribution,
  normalizeBarangayName,
  resolveDistributionBarangay,
  servedHouseholdKey,
} from '../../lib/barangay.js'

const norm = (s) => String(s || '').trim().toLowerCase()

const CATEGORY_ACCENT = {
  'Food & Nutrition': 'var(--cat-food)',
  'Hygiene & Personal Care': 'var(--cat-hygiene)',
  'Medical & Health Supplies': 'var(--cat-medical)',
  'Clothing & Linens': 'var(--cat-clothing)',
  'Shelter & Survival Gear': 'var(--cat-shelter)',
  'Education & Child Development': 'var(--cat-education)',
}

const fmtDate = (v) =>
  v ? new Date(v).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''

/* Add up quantities per item (+unit) so a detail panel stays short */
function sumByItem(rows) {
  const map = {}
  rows.forEach((r) => {
    const k = `${norm(r.item)}|${r.unit || ''}`
    if (!map[k]) map[k] = { item: r.item || '—', unit: r.unit || '', total: 0 }
    map[k].total += Number(r.quantity) || 0
  })
  return Object.values(map).sort((a, b) => b.total - a.total)
}

function Donut({ served, underserved, total, view, onPick }) {
  const r = 52
  const c = 2 * Math.PI * r
  const notYet = Math.max(0, total - served - underserved)

  // Cumulative offsets so the three arcs sit next to each other.
  const parts = []
  let acc = 0
  for (const s of [
    { key: 'served', n: served, color: 'var(--tone-green)' },
    { key: 'underserved', n: underserved, color: '#E8A33D' },
    { key: 'notYet', n: notYet, color: '#A32D2D' },
  ]) {
    const pct = total ? s.n / total : 0
    parts.push({ ...s, pct, offset: acc })
    acc += pct
  }

  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
        <circle cx="70" cy="70" r={r} fill="none" strokeWidth="18" stroke="var(--tone-gray-soft)" />
        {parts.map((s) => (
          <circle
            key={s.key}
            cx="70" cy="70" r={r} fill="none"
            strokeWidth={view === s.key ? 22 : 18}
            stroke={s.color}
            strokeDasharray={`${c * s.pct} ${c}`}
            strokeDashoffset={-c * s.offset}
            className="cursor-pointer transition-all"
            onClick={() => onPick(s.key)}
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-2xl font-bold text-ink">{served} / {total}</div>
        <div className="text-[10px] font-semibold text-faint">barangays served</div>
        <div className="mt-0.5 text-[9px] font-bold">
          <span className="text-[#8a5a10]">{underserved} underserved</span>
          {' · '}
          <span className="text-[#8a2626]">{notYet} not yet</span>
        </div>
      </div>
    </div>
  )
}

const segBtn = (active) =>
  `inline-flex items-center gap-2 rounded-lg border-2 px-3 py-1.5 text-xs font-bold transition ${
    active
      ? 'border-admin bg-admin text-white shadow-sm'
      : 'border-line bg-white text-ink hover:border-admin hover:bg-admin-light hover:text-admin-dark'
  }`

export default function ReportCharts({ donations, distributions, inventory, beneficiaries = [] }) {
  const [view, setView] = useState('served') // 'served' | 'notYet'
  const [pickedBrgy, setPickedBrgy] = useState(null)
  const [pickedItem, setPickedItem] = useState(null)
  const [pickedMonth, setPickedMonth] = useState(null)

  /* A distribution saved before the household had a barangay can fall back to
     the household's current barangay instead of being reported as unknown. */
  const householdBarangay = useMemo(
    () => createHouseholdBarangayLookup(beneficiaries),
    [beneficiaries]
  )

  /* Three states per barangay, classified by the same shared helper as the map
     and the dashboard, so all three screens show the same numbers:
       Served      – every registered household got aid
       Underserved – some aid, but registered households are still waiting
       Not yet     – no aid at all                                            */
  const coverage = useMemo(() => {
    const official = BARANGAY_POSITIONS.map((b) => b.name)
    /* Same normaliser as the map: "Brgy. Alae", "Sto. Niño", accents and
       hyphens all resolve to one official barangay instead of being dropped. */
    const officialKeys = new Set(official.map(normalizeBarangayName))

    const registered = {}
    beneficiaries.forEach((b) => {
      // Deceased households cannot receive aid, so they are not "waiting".
      if (b.status === 'deceased') return
      const key = normalizeBarangayName(b.barangay)
      if (!key || !officialKeys.has(key)) return
      registered[key] = (registered[key] || 0) + 1
    })

    // Only approved distributions count, and one household with several item
    // rows counts once – exactly like the map.
    const servedHouseholds = {}
    const distributed = {}
    distributions.forEach((d) => {
      if (!isServedDistribution(d)) return
      const key = normalizeBarangayName(resolveDistributionBarangay(d, householdBarangay))
      if (!key) return
      distributed[key] = (distributed[key] || 0) + 1
      const id = servedHouseholdKey(d)
      if (!id) return
      if (!servedHouseholds[key]) servedHouseholds[key] = new Set()
      servedHouseholds[key].add(id)
    })

    const stats = {}
    official.forEach((name) => {
      const key = normalizeBarangayName(name)
      stats[key] = {
        households: registered[key] || 0,
        servedHouseholds: servedHouseholds[key]?.size || 0,
        distributedCount: distributed[key] || 0,
      }
    })
    const grouped = classifyBarangayCoverage(official, stats)

    const unmatchedRows = distributions.filter((d) => {
      const resolved = resolveDistributionBarangay(d, householdBarangay)
      return !!String(resolved).trim() && !officialKeys.has(normalizeBarangayName(resolved))
    })

    return {
      ...grouped,
      registered,
      servedHouseholds,
      unmatched: unmatchedRows.length,
      unmatchedNames: [...new Set(unmatchedRows.map((d) => String(d.barangay).trim()))],
      /* Enough detail to find the exact row that still needs fixing. */
      unmatchedRows: unmatchedRows.slice(0, 5).map((d) => ({
        id: d.id,
        name: d.household_head || d.household_id || 'Household',
        barangay: String(d.barangay || '').trim(),
        date: d.created_at,
      })),
    }
  }, [distributions, beneficiaries, householdBarangay])

  const brgyDetail = useMemo(() => {
    if (!pickedBrgy) return null
    const rows = distributions.filter(
      (d) =>
        normalizeBarangayName(resolveDistributionBarangay(d, householdBarangay)) ===
        normalizeBarangayName(pickedBrgy)
    )
    const households = new Set(rows.map((d) => norm(d.household_head)).filter(Boolean))
    return {
      rows,
      households: households.size,
      registered: coverage.registered[norm(pickedBrgy)] || 0,
      items: sumByItem(rows),
    }
  }, [pickedBrgy, distributions, coverage, householdBarangay])

  /* Items with the most stock */
  const topStock = useMemo(
    () =>
      [...inventory]
        .filter((i) => Number(i.quantity_on_hand) > 0)
        .sort((a, b) => b.quantity_on_hand - a.quantity_on_hand)
        .slice(0, 8),
    [inventory]
  )
  const maxQty = topStock[0]?.quantity_on_hand || 1

  const itemDetail = useMemo(() => {
    if (!pickedItem) return null
    const rows = distributions.filter((d) => norm(d.item) === norm(pickedItem.item))
    const people = {}
    rows.forEach((d) => {
      const k = norm(d.household_head) || '—'
      if (!people[k]) people[k] = { name: d.household_head || '—', brgy: d.barangay, total: 0 }
      people[k].total += Number(d.quantity) || 0
    })
    return {
      given: rows.reduce((s, d) => s + (Number(d.quantity) || 0), 0),
      recipients: Object.values(people).sort((a, b) => b.total - a.total),
    }
  }, [pickedItem, distributions])

  /* Donations per month (last 6 months) */
  const monthly = useMemo(() => {
    const now = new Date()
    const months = []
    for (let k = 5; k >= 0; k--) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 1)
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString(undefined, { month: 'short' }),
        name: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        count: 0,
      })
    }
    donations.forEach((d) => {
      const m = months.find((x) => x.key === d.created_at?.slice(0, 7))
      if (m) m.count += 1
    })
    return { months, max: Math.max(1, ...months.map((m) => m.count)) }
  }, [donations])

  const currentKey = monthly.months[monthly.months.length - 1].key
  const activeKey = pickedMonth || currentKey
  const activeMonth = monthly.months.find((m) => m.key === activeKey)
  const monthDonations = useMemo(
    () => donations.filter((d) => d.created_at?.slice(0, 7) === activeKey),
    [donations, activeKey]
  )
  const monthDonors = useMemo(
    () => new Set(monthDonations.map((d) => d.donor_id || norm(d.donor_name)).filter(Boolean)).size,
    [monthDonations]
  )

  return (
    <div className="mb-6 space-y-4">
      {/* ── Barangay coverage ── */}
      <Card className="p-5">
        <div className="mb-4">
          <h2 className="text-sm font-bold text-ink">Barangay coverage</h2>
          <p className="text-[11px] text-faint">
            Which barangays already received aid, and which are still waiting (selected date range).
            <span className="no-print"> Tap the chart or a barangay to see details.</span>
          </p>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span className="rounded-full bg-beneficiary-light px-2.5 py-1 text-beneficiary-dark">
            Served: {coverage.served.length}
          </span>
          <span className="rounded-full bg-warn-bg px-2.5 py-1 text-warn-text">
            Underserved: {coverage.underserved.length}
          </span>
          <span className="rounded-full bg-admin-light px-2.5 py-1 text-admin-dark">
            Not yet served: {coverage.notYet.length}
          </span>
          <span className="rounded-full bg-line-soft px-2.5 py-1 text-muted">
            {Math.round((coverage.served.length / BARANGAY_POSITIONS.length) * 100)}% fully served
          </span>
        </div>

        <div className="flex flex-wrap items-start gap-6">
          <Donut
            served={coverage.served.length}
            underserved={coverage.underserved.length}
            total={BARANGAY_POSITIONS.length}
            view={view}
            onPick={(v) => { setView(v); setPickedBrgy(null) }}
          />

          <div className="min-w-[260px] flex-1">
            <div className="no-print mb-3 flex flex-wrap gap-2">
              <button onClick={() => { setView('served'); setPickedBrgy(null) }} className={segBtn(view === 'served')}>
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white/60" style={{ background: 'var(--tone-green)' }} />
                Served ({coverage.served.length})
              </button>
              <button onClick={() => { setView('underserved'); setPickedBrgy(null) }} className={segBtn(view === 'underserved')}>
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white/60" style={{ background: '#E8A33D' }} />
                Underserved ({coverage.underserved.length})
              </button>
              <button onClick={() => { setView('notYet'); setPickedBrgy(null) }} className={segBtn(view === 'notYet')}>
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white/60" style={{ background: '#A32D2D' }} />
                Not yet served ({coverage.notYet.length})
              </button>
            </div>

            {[
              ['served', coverage.served, 'Served'],
              ['underserved', coverage.underserved, 'Underserved'],
              ['notYet', coverage.notYet, 'Not yet served'],
            ].map(([g, names, title]) => (
              <div key={g} className={view === g ? 'block' : 'hidden print:block print:mt-3'}>
                <div className="mb-1.5 hidden text-xs font-bold text-ink print:block">{title} ({names.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {names.length === 0 && (
                    <span className="text-[11px] text-faint">
                      {g === 'served'
                        ? 'No barangay is fully served yet.'
                        : g === 'underserved'
                          ? 'No barangay has partial aid.'
                          : 'All barangays have received aid ✓'}
                    </span>
                  )}
                  {names.map((n) => {
                    const on = pickedBrgy === n
                    return (
                      <button
                        key={n}
                        onClick={() => setPickedBrgy(on ? null : n)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                          on
                            ? 'border-admin bg-admin text-white'
                            : g === 'served'
                              ? 'border-beneficiary/30 bg-beneficiary-light text-beneficiary-dark hover:border-beneficiary'
                              : g === 'underserved'
                                ? 'border-warn-border bg-warn-bg text-warn-text hover:border-admin'
                                : 'border-line bg-white text-ink hover:border-admin hover:text-admin-dark'
                        }`}
                      >
                        {n}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            {pickedBrgy && brgyDetail && (
              <div className="tab-fade mt-4 rounded-xl border border-line-soft bg-black/[0.03] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-ink">Brgy. {pickedBrgy}</div>
                  <button onClick={() => setPickedBrgy(null)} className="no-print text-[11px] font-bold text-muted hover:text-ink">
                    ✕ Close
                  </button>
                </div>
                {brgyDetail.rows.length === 0 ? (
                  <p className="mt-1 text-[11px] text-faint">No aid distributed here in this date range.</p>
                ) : (
                  <>
                    <p className="mt-1 text-[11px] text-muted">
                      {brgyDetail.households} of {brgyDetail.registered || '—'} registered household
                      {brgyDetail.registered === 1 ? '' : 's'} served ·{' '}
                      {brgyDetail.rows.length} distribution{brgyDetail.rows.length === 1 ? '' : 's'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {brgyDetail.items.map((it) => (
                        <span key={`${it.item}|${it.unit}`} className="rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-ink shadow-sm">
                          {it.item} · {it.total} {it.unit}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {coverage.unmatched > 0 && (
              <div className="mt-3 rounded-xl border border-warn-border bg-warn-bg/60 px-3 py-2 text-[11px] leading-snug text-warn-text">
                <p className="font-semibold">
                  ⚠ {coverage.unmatched} distribution record(s) still have a barangay name that isn't in the official list, so they aren't counted above.
                </p>
                {coverage.unmatchedRows.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {coverage.unmatchedRows.map((r) => (
                      <li key={r.id} className="flex flex-wrap gap-x-1">
                        <span className="font-bold">{r.name}</span>
                        <span>· “{r.barangay}”</span>
                        {r.date && <span>· {fmtDate(r.date)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {coverage.unmatched > coverage.unmatchedRows.length && (
                  <p>+{coverage.unmatched - coverage.unmatchedRows.length} more.</p>
                )}
                <p className="mt-1">
                  When the distribution has no barangay, the household's registered barangay is used.
                  If it is still listed here, correct the barangay on the distribution record or on the
                  household profile, then reload. Editing the donation does not change a released distribution.
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {/* ── Most stocked items ── */}
        <Card className="p-5">
          <h2 className="text-sm font-bold text-ink">Most stocked items</h2>
          <p className="mb-4 text-[11px] text-faint">
            Top items by quantity on hand (units differ, so compare with care).
            <span className="no-print"> Tap an item for details.</span>
          </p>
          {topStock.length === 0 ? (
            <p className="text-xs text-faint">No stock on hand.</p>
          ) : (
            <div className="space-y-2">
              {topStock.map((i) => {
                const accent = CATEGORY_ACCENT[i.category] || 'var(--cat-neutral)'
                const on = pickedItem?.id === i.id
                return (
                  <div key={i.id}>
                    <button
                      onClick={() => setPickedItem(on ? null : i)}
                      className={`w-full rounded-lg border-2 px-3 py-2 text-left transition ${
                        on ? 'border-admin bg-admin-light/50' : 'border-transparent hover:border-line hover:bg-black/[0.03]'
                      }`}
                    >
                      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink">{i.item}</span>
                        <span className="font-bold text-ink">
                          {i.quantity_on_hand} <span className="font-normal text-faint">{i.unit}</span>
                        </span>
                      </div>
                      <div className="h-3 overflow-hidden rounded-full bg-line-soft">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(3, (i.quantity_on_hand / maxQty) * 100)}%`, background: accent }}
                        />
                      </div>
                    </button>

                    {on && itemDetail && (
                      <div className="tab-fade mx-1 mt-1 rounded-xl border border-line-soft bg-black/[0.03] p-3 text-[11px]">
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
                          <span><b className="text-ink">{i.quantity_on_hand}</b> {i.unit} in stock</span>
                          <span><b className="text-ink">{itemDetail.given}</b> {i.unit} given out (selected range)</span>
                          {i.category && <span>{i.category}</span>}
                        </div>
                        {itemDetail.recipients.length === 0 ? (
                          <p className="mt-1.5 text-faint">Not given to anyone in this date range.</p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {itemDetail.recipients.slice(0, 8).map((p) => (
                              <span key={p.name} className="rounded-md bg-white px-2 py-1 font-semibold text-ink shadow-sm">
                                {p.name} · {p.total}
                              </span>
                            ))}
                            {itemDetail.recipients.length > 8 && (
                              <span className="px-1 py-1 text-faint">+{itemDetail.recipients.length - 8} more</span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        {/* ── Donations by month ── */}
        <Card className="p-5">
          <h2 className="text-sm font-bold text-ink">Donations by month</h2>
          <p className="mb-4 text-[11px] text-faint">
            {activeMonth?.name}
            <span className="no-print"> · tap a bar to switch month</span>
          </p>

          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-admin-light p-3">
              <div className="text-2xl font-bold text-admin-dark">{monthDonations.length}</div>
              <div className="text-[11px] font-semibold text-muted">donations</div>
            </div>
            <div className="rounded-lg bg-donor-light p-3">
              <div className="text-2xl font-bold text-donor-dark">{monthDonors}</div>
              <div className="text-[11px] font-semibold text-muted">donors</div>
            </div>
          </div>

          <div className="text-[11px] font-semibold text-muted">Last 6 months</div>
          <div className="mt-2 flex h-36 items-end gap-2">
            {monthly.months.map((m) => {
              const on = m.key === activeKey
              return (
                <button
                  key={m.key}
                  onClick={() => setPickedMonth(m.key)}
                  className={`flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-lg border-2 px-1 pb-1 transition ${
                    on ? 'border-admin/40 bg-admin-light/50' : 'border-transparent hover:border-line hover:bg-black/[0.03]'
                  }`}
                >
                  <span className="text-[11px] font-bold text-ink">{m.count}</span>
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${Math.max(4, (m.count / monthly.max) * 80)}px`,
                      background: on ? 'var(--tone-red)' : 'var(--chart-bar-off)',
                    }}
                  />
                  <span className={`text-[10px] ${on ? 'font-bold text-ink' : 'text-faint'}`}>{m.label}</span>
                </button>
              )
            })}
          </div>

          <div className="mt-4 border-t border-line-soft pt-3">
            <div className="mb-2 text-[11px] font-bold text-ink">What came in · {activeMonth?.name}</div>
            {monthDonations.length === 0 ? (
              <p className="text-[11px] text-faint">No donations this month.</p>
            ) : (
              <ul className="max-h-44 space-y-1 overflow-y-auto pr-1 text-[11px]">
                {monthDonations.slice(0, 30).map((d) => (
                  <li key={d.id} className="flex items-baseline justify-between gap-2 rounded-md bg-black/[0.03] px-2.5 py-1.5">
                    <span className="min-w-0 truncate">
                      <b className="text-ink">{d.donor_name || 'Anonymous'}</b>
                      <span className="text-muted"> · {d.item}{d.quantity ? ` (${d.quantity} ${d.unit || ''})` : ''}</span>
                    </span>
                    <span className="shrink-0 text-faint">{fmtDate(d.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}