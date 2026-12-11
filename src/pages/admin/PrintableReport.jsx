import { useMemo } from 'react'
import { BARANGAY_POSITIONS } from '../../components/ui/BarangayMap.jsx'
import {
  createHouseholdBarangayLookup,
  normalizeBarangayName,
  resolveDistributionBarangay,
} from '../../lib/barangay.js'

const norm = (s) => String(s || '').trim().toLowerCase()
const qty = (v) => Number(v) || 0

const fmtDate = (v) =>
  v ? new Date(v).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'

const fmtDateTime = (v) =>
  v
    ? new Date(v).toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'

function rangeLabel(from, to) {
  const long = (v) =>
    new Date(`${v}T00:00:00`).toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
  if (!from && !to) return 'All time'
  if (from && to && from === to) return long(from)
  if (from && to) return `${long(from)} – ${long(to)}`
  if (from) return `From ${long(from)}`
  return `Up to ${long(to)}`
}

function Stat({ label, value, note }) {
  return (
    <div className="border border-gray-400 px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-600">{label}</div>
      <div className="mt-0.5 text-xl font-bold leading-none text-black">{value}</div>
      {note ? <div className="mt-1 text-[10px] leading-tight text-gray-600">{note}</div> : null}
    </div>
  )
}

function Th({ children, className = '' }) {
  return (
    <th className={`border border-gray-400 bg-gray-100 px-2 py-1 text-left text-[10px] font-bold uppercase tracking-wide text-gray-800 ${className}`}>
      {children}
    </th>
  )
}

function Td({ children, className = '' }) {
  return <td className={`border border-gray-300 px-2 py-1 align-top text-[10px] text-black ${className}`}>{children}</td>
}

export default function PrintableReport({ donations = [], distributions = [], inventory = [], beneficiaries = [], dateFrom = '', dateTo = '' }) {
  const report = useMemo(() => {
    const claimedRows = distributions.filter((d) => !!d.released_at)
    const totalItems = distributions.reduce((s, d) => s + qty(d.quantity), 0)
    const claimedItems = claimedRows.reduce((s, d) => s + qty(d.quantity), 0)
    const donors = new Set(donations.map((d) => d.donor_id || norm(d.donor_name)).filter(Boolean)).size

    const householdBarangay = createHouseholdBarangayLookup(beneficiaries)
    const official = BARANGAY_POSITIONS.map((b) => b.name)
    const servedKeys = new Set(
      distributions
        .map((d) => normalizeBarangayName(resolveDistributionBarangay(d, householdBarangay)))
        .filter(Boolean)
    )
    const served = official.filter((n) => servedKeys.has(normalizeBarangayName(n)))
    const notYet = official.filter((n) => !servedKeys.has(normalizeBarangayName(n)))
    const officialKeys = new Set(official.map(normalizeBarangayName))
    const unmatchedRows = distributions.filter((d) => {
      const resolved = resolveDistributionBarangay(d, householdBarangay)
      return !!String(resolved).trim() && !officialKeys.has(normalizeBarangayName(resolved))
    })
    const unmatched = unmatchedRows.length
    const unmatchedNames = [...new Set(unmatchedRows.map((d) => String(d.barangay).trim()))]

    const now = new Date()
    const monthly = []
    for (let k = 5; k >= 0; k--) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 1)
      monthly.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString(undefined, { month: 'short' }),
        name: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        count: 0,
      })
    }
    donations.forEach((d) => {
      const m = monthly.find((x) => x.key === d.created_at?.slice(0, 7))
      if (m) m.count += 1
    })
    const monthlyMax = Math.max(1, ...monthly.map((m) => m.count))

    const givenMap = {}
    distributions.forEach((d) => {
      const key = `${d.category || ''}|${d.item || ''}|${d.unit || ''}`
      givenMap[key] = (givenMap[key] || 0) + qty(d.quantity)
    })
    const stockRows = inventory
      .map((inv) => {
        const key = `${inv.category || ''}|${inv.item || ''}|${inv.unit || ''}`
        return {
          id: inv.id,
          category: inv.category || 'Uncategorized',
          item: inv.item || '—',
          unit: inv.unit || '',
          remaining: qty(inv.quantity_on_hand),
          given: givenMap[key] || 0,
        }
      })
      .filter((r) => r.remaining > 0 || r.given > 0)
      .sort((a, b) => a.category.localeCompare(b.category) || a.item.localeCompare(b.item))
    const topStock = [...stockRows].filter((r) => r.remaining > 0).sort((a, b) => b.remaining - a.remaining).slice(0, 8)
    const topMax = topStock[0]?.remaining || 1

    const brgyMap = {}
    const ensure = (raw) => {
      const key = normalizeBarangayName(raw) || 'unspecified'
      if (!brgyMap[key]) {
        brgyMap[key] = {
          key,
          label: raw && key !== 'unspecified' ? String(raw).trim() : 'No barangay recorded',
          donations: 0,
          confirmed: 0,
          distributions: 0,
          households: new Set(),
        }
      }
      return brgyMap[key]
    }
    donations.forEach((d) => {
      const r = ensure(d.barangay)
      r.donations += 1
      if (d.status === 'confirmed') r.confirmed += 1
    })
    distributions.forEach((d) => {
      const r = ensure(resolveDistributionBarangay(d, householdBarangay))
      r.distributions += 1
      const id = d.serial_number || d.household_head
      if (id) r.households.add(id)
    })
    const barangayRows = Object.values(brgyMap)
      .map((r) => ({ ...r, households: r.households.size }))
      .sort((a, b) => b.donations + b.distributions - (a.donations + a.distributions))

    const distributionRows = [...distributions].sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    )

    return {
      claimed: claimedRows.length,
      unclaimed: distributions.length - claimedRows.length,
      totalItems,
      claimedItems,
      unclaimedItems: totalItems - claimedItems,
      donors,
      served,
      notYet,
      unmatched,
      unmatchedNames,
      monthly,
      monthlyMax,
      stockRows,
      topStock,
      topMax,
      barangayRows,
      distributionRows,
    }
  }, [donations, distributions, inventory, beneficiaries])

  const servedPct = BARANGAY_POSITIONS.length ? report.served.length / BARANGAY_POSITIONS.length : 0
  const circleR = 44
  const circleC = 2 * Math.PI * circleR

  return (
    <div className="ba-report text-[11px] leading-snug text-black">
      <style>{`
        .ba-report { font-family: Arial, Helvetica, sans-serif; }
        .ba-report table { border-collapse: collapse; width: 100%; }
        .ba-report thead { display: table-header-group; }
        .ba-report tr { break-inside: avoid; page-break-inside: avoid; }
        .ba-report h1, .ba-report h2 { break-after: avoid; page-break-after: avoid; }
        .ba-report .ba-keep { break-inside: avoid; page-break-inside: avoid; }
        @media print {
          .ba-report { color: #000 !important; }
          .ba-report .ba-page-break { break-before: page; page-break-before: always; }
        }
      `}</style>

      {/* ── Formal report header ── */}
      <header className="border-b-2 border-black pb-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-gray-600">
              BantayAyuda · MSWDO Assistance Monitoring
            </div>
            <h1 className="mt-1 text-xl font-bold uppercase tracking-wide text-black">
              Assistance &amp; Donation Report
            </h1>
            <div className="mt-1 text-[11px] text-gray-700">
              Household aid, donation, and inventory summary for the selected period.
            </div>
          </div>
          <div className="shrink-0 text-right text-[10px] text-gray-700">
            <div><span className="font-bold text-black">Period:</span> {rangeLabel(dateFrom, dateTo)}</div>
            <div><span className="font-bold text-black">Generated:</span> {fmtDateTime(new Date())}</div>
            <div><span className="font-bold text-black">Source:</span> Supabase live data</div>
          </div>
        </div>
      </header>

      {/* ── Summary ── */}
      <section className="mt-4">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-black">Summary</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <Stat label="Donations" value={donations.length} note={`${report.donors} donor${report.donors === 1 ? '' : 's'}`} />
          <Stat label="Distribution records" value={distributions.length} note={`${report.claimed} claimed · ${report.unclaimed} unclaimed`} />
          <Stat label="Households registered" value={beneficiaries.length} />
          <Stat label="Items recorded" value={report.totalItems} note={`${report.claimedItems} released · ${report.unclaimedItems} pending`} />
          <Stat label="Barangays served" value={`${report.served.length} / ${BARANGAY_POSITIONS.length}`} />
          <Stat label="Stock items" value={report.stockRows.length} />
        </div>
      </section>

      {/* ── Barangay coverage ── */}
      <section className="ba-keep mt-5">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-black">1. Barangay coverage</h2>
        <div className="flex flex-wrap items-start gap-5">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle cx="60" cy="60" r={circleR} fill="none" stroke="#d1d5db" strokeWidth="14" />
              <circle
                cx="60"
                cy="60"
                r={circleR}
                fill="none"
                stroke="#2f855a"
                strokeWidth="14"
                strokeDasharray={`${circleC * servedPct} ${circleC}`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-lg font-bold text-black">{report.served.length} / {BARANGAY_POSITIONS.length}</div>
              <div className="text-[9px] font-semibold uppercase tracking-wide text-gray-600">barangays served</div>
            </div>
          </div>
          <div className="min-w-[240px] flex-1 space-y-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-gray-700">Given aid ({report.served.length})</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {report.served.length === 0 ? (
                  <span className="text-[10px] text-gray-600">None yet.</span>
                ) : (
                  report.served.map((n) => (
                    <span key={n} className="border border-green-700 bg-green-50 px-1.5 py-0.5 text-[10px] text-green-900">{n}</span>
                  ))
                )}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-gray-700">Not yet served ({report.notYet.length})</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {report.notYet.length === 0 ? (
                  <span className="text-[10px] text-gray-600">All barangays served.</span>
                ) : (
                  report.notYet.map((n) => (
                    <span key={n} className="border border-gray-400 bg-gray-50 px-1.5 py-0.5 text-[10px] text-gray-800">{n}</span>
                  ))
                )}
              </div>
            </div>
            {report.unmatched > 0 && (
              <p className="text-[10px] text-gray-700">
                Note: {report.unmatched} distribution record{report.unmatched === 1 ? '' : 's'} use a barangay name that is not in the official list
                {report.unmatchedNames.length > 0 ? ` (${report.unmatchedNames.join(', ')})` : ''}.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ── Donations by month ── */}
      <section className="ba-keep mt-5">
        <h2 className="mb-1 text-xs font-bold uppercase tracking-wide text-black">2. Donations by month</h2>
        <p className="mb-2 text-[10px] text-gray-600">Number of confirmed and recorded donations received per month.</p>
        <div className="flex h-32 items-end gap-3 border-b border-gray-400 pb-1">
          {report.monthly.map((m) => (
            <div key={m.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[10px] font-bold text-black">{m.count}</span>
              <div
                className="w-full max-w-[52px] bg-[#1d5fa8]"
                style={{ height: `${Math.max(3, (m.count / report.monthlyMax) * 84)}px` }}
                title={`${m.name}: ${m.count} donation${m.count === 1 ? '' : 's'}`}
              />
              <span className="text-[9px] font-semibold text-gray-700">{m.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── Most stocked items ── */}
      <section className="ba-keep mt-5">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-black">3. Most stocked items</h2>
        {report.topStock.length === 0 ? (
          <p className="text-[10px] text-gray-600">No stock on hand.</p>
        ) : (
          <div className="space-y-1.5">
            {report.topStock.map((i) => (
              <div key={i.id} className="flex items-center gap-2">
                <div className="w-40 shrink-0 truncate text-[10px] font-semibold text-black">{i.item}</div>
                <div className="h-3 flex-1 border border-gray-300 bg-gray-100">
                  <div className="h-full bg-[#2f855a]" style={{ width: `${Math.max(2, (i.remaining / report.topMax) * 100)}%` }} />
                </div>
                <div className="w-24 shrink-0 text-right text-[10px] text-gray-800">{i.remaining} {i.unit}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Stock status table ── */}
      <section className="mt-5">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-black">4. Stock status</h2>
        {report.stockRows.length === 0 ? (
          <p className="text-[10px] text-gray-600">No stock or distribution records in this period.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <Th>Category</Th>
                <Th>Item</Th>
                <Th className="text-right">Stock on hand</Th>
                <Th className="text-right">Given out in period</Th>
                <Th>Unit</Th>
              </tr>
            </thead>
            <tbody>
              {report.stockRows.map((r) => (
                <tr key={r.id}>
                  <Td>{r.category}</Td>
                  <Td className="font-semibold">{r.item}</Td>
                  <Td className="text-right">{r.remaining}</Td>
                  <Td className="text-right">{r.given}</Td>
                  <Td>{r.unit || '—'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ── Barangay summary ── */}
      <section className="mt-5">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-black">5. Barangay summary</h2>
        {report.barangayRows.length === 0 ? (
          <p className="text-[10px] text-gray-600">No donations or distributions in this period.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <Th>Barangay</Th>
                <Th className="text-right">Donations from barangay</Th>
                <Th className="text-right">Confirmed</Th>
                <Th className="text-right">Distribution records</Th>
                <Th className="text-right">Households given aid</Th>
              </tr>
            </thead>
            <tbody>
              {report.barangayRows.map((r) => (
                <tr key={r.key}>
                  <Td className="font-semibold">{r.label}</Td>
                  <Td className="text-right">{r.donations}</Td>
                  <Td className="text-right">{r.confirmed}</Td>
                  <Td className="text-right">{r.distributions}</Td>
                  <Td className="text-right">{r.households}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ── Distribution records ── */}
      <section className="mt-5">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-black">6. Distribution records</h2>
        {report.distributionRows.length === 0 ? (
          <p className="text-[10px] text-gray-600">No distribution records in this period.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Household</Th>
                <Th>Barangay</Th>
                <Th>Item</Th>
                <Th className="text-right">Qty</Th>
                <Th>Unit</Th>
                <Th>Claim status</Th>
                <Th>Released</Th>
              </tr>
            </thead>
            <tbody>
              {report.distributionRows.map((d) => (
                <tr key={d.id}>
                  <Td>{fmtDate(d.created_at)}</Td>
                  <Td className="font-semibold">{d.household_head || '—'}</Td>
                  <Td>{d.barangay || '—'}</Td>
                  <Td>{d.item || '—'}</Td>
                  <Td className="text-right">{d.quantity ?? '—'}</Td>
                  <Td>{d.unit || '—'}</Td>
                  <Td>{d.released_at ? 'Claimed' : 'Unclaimed'}</Td>
                  <Td>{d.released_at ? fmtDate(d.released_at) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ── Signatures ── */}
      <footer className="ba-keep mt-10">
        <div className="grid grid-cols-2 gap-12">
          <div>
            <div className="border-t border-black pt-1 text-[10px] font-semibold text-gray-800">Prepared by</div>
            <div className="text-[9px] text-gray-600">MSWDO staff / authorized personnel</div>
          </div>
          <div>
            <div className="border-t border-black pt-1 text-[10px] font-semibold text-gray-800">Noted by</div>
            <div className="text-[9px] text-gray-600">MSWDO Officer / Barangay Official</div>
          </div>
        </div>
        <div className="mt-5 border-t border-gray-300 pt-2 text-center text-[9px] text-gray-500">
          Generated by BantayAyuda from Supabase records · {fmtDateTime(new Date())}
        </div>
      </footer>
    </div>
  )
}
