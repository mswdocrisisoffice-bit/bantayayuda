import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../../lib/supabase.js'
import { donorInitial } from '../../lib/donorDisplay.js'
import ManoloFortichBoundary from './ManoloFortichBoundary.jsx'
import { MANOLO_FORTICH_BOUNDS_ARRAY, MANOLO_FORTICH_PAN_BOUNDS_ARRAY } from '../../lib/manoloFortich.js'

// Official coordinates for all 22 barangays of Manolo Fortich, Bukidnon
// Source: PhilAtlas / PSA barangay profiles
export const BARANGAY_POSITIONS = [
  { name: 'Agusan Canyon', lat: 8.3263, lng: 124.8086 },
  { name: 'Alae', lat: 8.4178, lng: 124.8089 },
  { name: 'Dahilayan', lat: 8.2215, lng: 124.8490 },
  { name: 'Dalirig', lat: 8.3763, lng: 124.9004 },
  { name: 'Damilag', lat: 8.3503, lng: 124.8121 },
  { name: 'Diclum', lat: 8.3740, lng: 124.8480 },
  { name: 'Guilang-guilang', lat: 8.4589, lng: 125.0407 },
  { name: 'Kalugmanan', lat: 8.2780, lng: 124.8601 },
  { name: 'Lindaban', lat: 8.2910, lng: 124.8455 },
  { name: 'Lingion', lat: 8.4040, lng: 124.8871 },
  { name: 'Lunocan', lat: 8.4143, lng: 124.8231 },
  { name: 'Maluko', lat: 8.3732, lng: 124.9538 },
  { name: 'Mambatangan', lat: 8.4762, lng: 124.8056 },
  { name: 'Mampayag', lat: 8.2644, lng: 124.8285 },
  { name: 'Mantibugao', lat: 8.4595, lng: 124.8219 },
  { name: 'Minsuro', lat: 8.5112, lng: 124.8295 },
  { name: 'San Miguel', lat: 8.3890, lng: 124.8332 },
  { name: 'Sankanan', lat: 8.3160, lng: 124.8579 },
  { name: 'Santiago', lat: 8.4386, lng: 124.9934 },
  { name: 'Santo Niño', lat: 8.4311, lng: 124.8615 },
  { name: 'Tankulan', lat: 8.3688, lng: 124.8641 },
  { name: 'Ticala', lat: 8.3412, lng: 124.8911 },
]

const DONOR_COLOR = '#2563A8'

// Barangay names are typed freely in donations, beneficiaries and distributions
// ("Alae", "Brgy. Alae", "Santo Nino"). Normalise both the official list and the
// stored values before matching, otherwise a served barangay looks unserved.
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

// A distribution only counts as aid delivered once staff have approved it.
// "pending" rows are still just an assignment.
const SERVED_DISTRIBUTION_STATUSES = new Set(['confirmed', 'completed', 'approved', 'distributed'])

// Direct reads collect distinct household ids in a Set; the public map RPC
// returns an aggregate count. Either source can answer "how many served?".
function servedHouseholdsOf(s) {
  return Math.max(s?.householdsServedSet?.size || 0, s?.householdsServed || 0)
}

const STATUS_COLORS = {
  none: '#888780',
  hasDonations: '#639922',
  partial: '#E8A33D',
  served: '#4A7A2E',
  unserved: '#A32D2D',
}

const iconCache = new Map()

// Icons are wrapped in a larger invisible box so the tappable area is
// bigger than the visible dot — much easier to hit on a phone screen.
function makeCircleIcon(color, { muted = false } = {}) {
  const key = `circle:${color}:${muted}`
  if (iconCache.has(key)) return iconCache.get(key)

  const size = muted ? 12 : 20
  const icon = L.divIcon({
    className: '',
    html: `<div style="
      width: 44px; height: 44px; display:flex; align-items:center; justify-content:center;
    ">
      <div style="
        width: ${size}px; height: ${size}px; border-radius: 50%;
        background:${color}; border:3px solid white;
        box-shadow: 0 1px 5px rgba(15,23,42,0.35), 0 0 0 1px rgba(15,23,42,0.08);
      "></div>
    </div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -15],
  })
  iconCache.set(key, icon)
  return icon
}

// The donor diamond is painted in the top-right of the same 44px box as the
// recipient dot. Both markers therefore share one coordinate, so a donation is
// never shown floating over a neighbouring barangay when you zoom in.
function makeDonorIcon() {
  if (iconCache.has('donor')) return iconCache.get('donor')

  const icon = L.divIcon({
    className: 'map-donor-pin',
    html: `<div style="width:44px;height:44px;position:relative;">
      <div style="
        position:absolute; left:25px; top:3px; width:15px; height:15px;
        background:${DONOR_COLOR}; border:3px solid white; transform: rotate(45deg);
        box-shadow: 0 1px 5px rgba(15,23,42,0.35); pointer-events:auto;
      "></div>
    </div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [12, -12],
  })
  iconCache.set('donor', icon)
  return icon
}

// Keeps track of the current zoom level so labels can be revealed as the user
// zooms in. At the fitted view (zoom 10) the 22 barangays sit too close together
// for every name to be readable, so only barangays with activity are labelled.
function ZoomTracker({ onZoom }) {
  const map = useMapEvents({
    zoomend() {
      onZoom(map.getZoom())
    },
  })

  useEffect(() => {
    onZoom(map.getZoom())
  }, [map, onZoom])

  return null
}

// Tapping a Served / Underserved chip moves the map to the next barangay in that
// group and opens its pin, so the totals above the map are a shortcut rather
// than just a label.
function MapFocus({ focus, markerRefs }) {
  const map = useMap()

  useEffect(() => {
    if (!focus) return
    const marker = markerRefs.current[focus.name]
    if (!marker) return
    map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), 12), { duration: 0.5 })
    const timer = setTimeout(() => marker.openPopup(), 550)
    return () => clearTimeout(timer)
  }, [focus, map, markerRefs])

  return null
}

function StatusDot({ color, shape = 'circle' }) {
  return (
    <span
      className={shape === 'diamond' ? 'inline-block h-2.5 w-2.5 rotate-45' : 'inline-block h-2.5 w-2.5 rounded-full'}
      style={{ background: color }}
    />
  )
}

export default function BarangayMap({ height = '320px', privacy = 'initial', refreshKey = 0 }) {
  const [statsByBarangay, setStatsByBarangay] = useState({})
  const [unmatchedAid, setUnmatchedAid] = useState([])
  const [donorStatsByBarangay, setDonorStatsByBarangay] = useState({})
  const [loading, setLoading] = useState(true)
  const [showDonors, setShowDonors] = useState(true)
  const [showRecipients, setShowRecipients] = useState(true)
  const [showNames, setShowNames] = useState(true)
  const [zoom, setZoom] = useState(0)
  const [focus, setFocus] = useState(null)
  const markerRefs = useRef({})
  const cycleRef = useRef({ served: -1, underserved: -1, notYet: -1 })

  const handleZoom = useCallback((nextZoom) => setZoom(nextZoom), [])

  useEffect(() => {
    async function load() {
      // Public/donor maps use masked RPCs so real donor names and household
      // details are never downloaded. Staff maps keep the full names.
      const isPublic = privacy === 'initial'
      const maskedDonations = isPublic
        ? supabase.rpc('public_donations_map')
        : Promise.resolve(null)
      const publicMapStats = isPublic
        ? supabase.rpc('public_barangay_map')
        : Promise.resolve(null)
      const [rpcDonations, publicMapRes, beneficiariesRes, distributionsRes] = await Promise.all([
        maskedDonations,
        publicMapStats,
        isPublic
          ? Promise.resolve({ data: null })
          : supabase
              .from('beneficiaries')
              .select('barangay, household_size, status')
              .is('archived_at', null),
        isPublic
          ? Promise.resolve({ data: null })
          : supabase
              .from('distributions')
              .select('id, barangay, household_head, household_id, contact_primary, status')
              .is('archived_at', null),
      ])

      let donationsData
      if (privacy === 'initial' && rpcDonations && !rpcDonations.error) {
        donationsData = (rpcDonations.data || []).map((row) => ({
          ...row,
          donor_name: donorInitial(row.donor_name),
        }))
      } else {
        const { data } = await supabase
          .from('donations')
          .select('barangay, status, donor_name, donor_id, item, quantity, unit, created_at')
          .neq('status', 'archived')
        donationsData = (data || []).map((row) => ({
          ...row,
          donor_name: privacy === 'initial' ? donorInitial(row.donor_name) : row.donor_name,
        }))
      }

      const officialKeys = new Set(BARANGAY_POSITIONS.map((b) => normalizeBarangayName(b.name)))
      const unmatched = new Set()

      const stats = {}
      function ensure(key) {
        if (!stats[key]) {
          stats[key] = {
            donationCount: 0,
            confirmedCount: 0,
            households: 0,
            members: 0,
            distributedCount: 0,
            householdsServed: 0,
            householdsServedSet: new Set(),
          }
        }
        return stats[key]
      }

      const donorStats = {}
      function ensureDonor(key) {
        if (!donorStats[key]) {
          donorStats[key] = { donationCount: 0, confirmedCount: 0, donorKeys: new Set(), entries: [] }
        }
        return donorStats[key]
      }

      donationsData.forEach((d) => {
        const key = normalizeBarangayName(d.barangay) || 'unspecified'

        const s = ensure(key)
        s.donationCount += 1
        if (d.status === 'confirmed') s.confirmedCount += 1

        // Donations are logged by the donor's own barangay — this is the
        // "where aid came from" side of the map.
        const ds = ensureDonor(key)
        ds.donationCount += 1
        if (d.status === 'confirmed') ds.confirmedCount += 1
        const donorKey = d.donor_key || d.donor_id || d.donor_name
        if (donorKey) ds.donorKeys.add(donorKey)
        ds.entries.push({
          donorName: d.donor_name || 'Anonymous',
          item: d.item || '—',
          quantity: d.quantity,
          unit: d.unit,
          createdAt: d.created_at,
        })
      })
      ;(beneficiariesRes.data || []).forEach((b) => {
        // A deceased household can no longer receive aid, so it must not keep
        // a barangay from ever reaching "Served".
        if (b.status === 'deceased') return
        const key = normalizeBarangayName(b.barangay) || 'unspecified'
        if (key !== 'unspecified' && !officialKeys.has(key)) unmatched.add(String(b.barangay).trim())
        const s = ensure(key)
        s.households += 1
        s.members += Number(b.household_size) || 0
      })
      ;(distributionsRes.data || []).forEach((d) => {
        // Older rows have no status; treat those as delivered. Skip pending or
        // rejected rows so a served barangay is never hidden by an assignment.
        const status = String(d.status || 'confirmed').toLowerCase()
        if (!SERVED_DISTRIBUTION_STATUSES.has(status)) return

        const key = normalizeBarangayName(d.barangay) || 'unspecified'
        if (key !== 'unspecified' && !officialKeys.has(key)) unmatched.add(String(d.barangay).trim())
        const s = ensure(key)
        s.distributedCount += 1
        // Fall back to the distribution id so a served row still counts when
        // the household fields are empty.
        const id = d.household_id || d.household_head || d.contact_primary || d.id
        if (id) s.householdsServedSet.add(id)
      })

      // Public/donor viewers cannot read beneficiaries or distributions
      // directly. Use the aggregate RPC when it is available.
      if (publicMapRes && !publicMapRes.error && Array.isArray(publicMapRes.data)) {
        publicMapRes.data.forEach((row) => {
          const key = normalizeBarangayName(row.barangay)
          if (!key) return
          const s = ensure(key)
          // Several raw spellings ("Alae", "Brgy. Alae") can share one
          // normalised key, so add their counts together.
          s.households += Number(row.households) || 0
          s.householdsServed = (s.householdsServed || 0) + (Number(row.served_households) || 0)
          s.distributedCount += Number(row.distributions) || 0
        })
      }

      setStatsByBarangay(stats)
      setDonorStatsByBarangay(donorStats)
      setUnmatchedAid([...unmatched].filter(Boolean))
      setLoading(false)
    }
    load()
  }, [privacy, refreshKey])

  /* Three clear states, the same wording everywhere:
       Served       – every registered household got aid (or none are registered)
       Underserved  – aid reached the barangay, but some households are waiting
       Not yet served – no aid at all                                          */
  const statusCounts = BARANGAY_POSITIONS.reduce(
    (acc, b) => {
      const s = statsByBarangay[normalizeBarangayName(b.name)]
      const servedHouseholds = servedHouseholdsOf(s)
      const households = s?.households || 0
      const isServed = servedHouseholds > 0 || (s?.distributedCount || 0) > 0

      if (!isServed) acc.notYet += 1
      else if (households === 0 || servedHouseholds >= households) acc.served += 1
      else acc.underserved += 1
      return acc
    },
    { served: 0, underserved: 0, notYet: 0 }
  )

  // Split the 22 barangays once so each chip can cycle through its own group.
  const barangayGroups = useMemo(() => {
    const served = []
    const underserved = []
    const notYet = []
    BARANGAY_POSITIONS.forEach((b) => {
      const s = statsByBarangay[normalizeBarangayName(b.name)]
      const servedHouseholds = servedHouseholdsOf(s)
      const households = s?.households || 0
      const isServed = servedHouseholds > 0 || (s?.distributedCount || 0) > 0
      if (!isServed) notYet.push(b)
      else if (households === 0 || servedHouseholds >= households) served.push(b)
      else underserved.push(b)
    })
    return { served, underserved, notYet }
  }, [statsByBarangay])

  function jumpTo(kind) {
    const list = barangayGroups[kind]
    if (!list.length) return
    setShowRecipients(true)
    const next = (cycleRef.current[kind] + 1) % list.length
    cycleRef.current[kind] = next
    const b = list[next]
    setFocus({ name: b.name, lat: b.lat, lng: b.lng, at: Date.now() })
  }

  return (
    // `isolate` keeps Leaflet's internal z-indexes (panes 400, controls 1000) inside this box,
    // so the map can never paint on top of the PIN lock screen. z-[35] keeps popups above the
    // page content while the phone bottom navigation (z-[38]) stays tappable on top of the map,
    // and the PIN buttons (z-40) stay above both.
    <div className="relative z-[35] isolate">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] font-semibold text-muted sm:text-[11px]">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={showDonors} onChange={(e) => setShowDonors(e.target.checked)} />
          <StatusDot color={DONOR_COLOR} shape="diamond" />
          Donor locations
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={showRecipients} onChange={(e) => setShowRecipients(e.target.checked)} />
          <StatusDot color={STATUS_COLORS.served} />
          Recipient / aid progress
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} />
          Barangay names
        </label>
        {showNames && zoom < 11 && (
          <span className="text-[10px] font-normal text-faint">Zoom in for all names</span>
        )}
      </div>

      {/* Always-visible totals. Tap one to jump to the next barangay in that
          group; tap again to cycle through the rest. */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => jumpTo('served')}
          disabled={barangayGroups.served.length === 0}
          title="Show a served barangay on the map"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#4A7A2E]/10 px-2.5 py-1 text-[#3c642a] transition hover:bg-[#4A7A2E]/20 disabled:cursor-default disabled:opacity-60"
        >
          <StatusDot color={STATUS_COLORS.served} />
          Served: {statusCounts.served}
          <span aria-hidden="true" className="text-[10px] opacity-70">›</span>
        </button>
        <button
          type="button"
          onClick={() => jumpTo('underserved')}
          disabled={barangayGroups.underserved.length === 0}
          title="Show an underserved barangay on the map"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#E8A33D]/15 px-2.5 py-1 text-[#8a5a10] transition hover:bg-[#E8A33D]/25 disabled:cursor-default disabled:opacity-60"
        >
          <StatusDot color={STATUS_COLORS.partial} />
          Underserved: {statusCounts.underserved}
          <span aria-hidden="true" className="text-[10px] opacity-70">›</span>
        </button>
        <button
          type="button"
          onClick={() => jumpTo('notYet')}
          disabled={barangayGroups.notYet.length === 0}
          title="Show a barangay that has not received aid yet"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#A32D2D]/10 px-2.5 py-1 text-[#8a2626] transition hover:bg-[#A32D2D]/20 disabled:cursor-default disabled:opacity-60"
        >
          <StatusDot color={STATUS_COLORS.unserved} />
          Not yet served: {statusCounts.notYet}
          <span aria-hidden="true" className="text-[10px] opacity-70">›</span>
        </button>
      </div>
      <p className="mb-2 text-[10px] font-semibold text-faint">
        Tap a total to jump to a barangay. Served = all households covered ·
        Underserved = some aid, some waiting · Not yet served = no aid.
      </p>

      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-faint">
        <span className="flex items-center gap-1"><StatusDot color={STATUS_COLORS.served} /> Served</span>
        <span className="flex items-center gap-1"><StatusDot color={STATUS_COLORS.partial} /> Underserved</span>
        <span className="flex items-center gap-1"><StatusDot color={STATUS_COLORS.unserved} /> Not yet served</span>
        <span className="flex items-center gap-1"><StatusDot color={DONOR_COLOR} shape="diamond" /> Donor location (where aid came from)</span>
      </div>

      {unmatchedAid.length > 0 && (
        <p className="mb-2 rounded-lg border border-warn-border bg-warn-bg px-2.5 py-1.5 text-[10px] font-semibold text-warn-text">
          ⚠ Some records use a barangay name that doesn’t match the 22 official barangays, so they
          have no pin: {unmatchedAid.slice(0, 6).join(', ')}
          {unmatchedAid.length > 6 ? ` +${unmatchedAid.length - 6} more` : ''}. Fix the spelling in the
          beneficiary or distribution record.
        </p>
      )}

      <div style={{ height, width: '100%' }} className="barangay-map-frame relative min-w-0 overflow-hidden rounded-lg border border-line">
        <MapContainer
          bounds={MANOLO_FORTICH_BOUNDS_ARRAY}
          boundsOptions={{ padding: [12, 12] }}
          maxBounds={MANOLO_FORTICH_PAN_BOUNDS_ARRAY}
          maxBoundsViscosity={1.0}
          minZoom={10}
          maxZoom={16}
          style={{ height: '100%', width: '100%', background: '#e6edf5' }}
          scrollWheelZoom={false}
          tap={true}
          tapTolerance={30}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <ManoloFortichBoundary />
          <ZoomTracker onZoom={handleZoom} />
          <MapFocus focus={focus} markerRefs={markerRefs} />

          {showRecipients && BARANGAY_POSITIONS.map((b, index) => {
            const s = statsByBarangay[normalizeBarangayName(b.name)]
            const householdsServed = servedHouseholdsOf(s)
            const households = s?.households || 0
            const distributedCount = s?.distributedCount || 0
            const hasDonations = (s?.donationCount || 0) > 0
            // "Served" means aid actually reached this barangay, not just that
            // donations came from it. Underserved stays red until aid is recorded.
            const isServed = householdsServed > 0 || distributedCount > 0
            const fullyServed = isServed && (households === 0 || householdsServed >= households)

            // Served comes only from distributions/beneficiaries. Donations
            // are "where aid came from" and are drawn as the donor diamond.
            const color = fullyServed
              ? STATUS_COLORS.served
              : isServed
                ? STATUS_COLORS.partial
                : STATUS_COLORS.unserved
            const statusLabel = fullyServed ? 'Served' : isServed ? 'Underserved' : 'Not yet served'
            const statusColor = fullyServed
              ? STATUS_COLORS.served
              : isServed
                ? '#B77917'
                : STATUS_COLORS.unserved

            // Alternate above/below so neighbouring barangay names do not
            // stack on top of each other. At the fitted zoom only barangays
            // with activity are labelled; zooming in reveals the rest. Names
            // can be hidden entirely from the control above the map.
            const labelAbove = index % 2 === 0
            const hasActivity = (s?.donationCount || 0) > 0 || households > 0 || (s?.distributedCount || 0) > 0
            const showLabel = showNames && (hasActivity || zoom >= 11)

            return (
              <Marker
                key={`recipient-${b.name}`}
                position={[b.lat, b.lng]}
                icon={makeCircleIcon(color)}
                title={`Brgy. ${b.name} — ${statusLabel}`}
                ref={(marker) => {
                  if (marker) markerRefs.current[b.name] = marker
                }}
              >
                <Popup className="map-info-popup" autoPanPadding={[12, 12]} maxHeight={150}>
                  <div style={{ fontSize: '12px' }}>
                    <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>Brgy. {b.name} — Recipients</div>
                    <div style={{ fontWeight: 'bold', marginBottom: '4px', color: statusColor }}>{statusLabel}</div>
                    {loading && <div>Loading…</div>}
                    {!loading && (
                      <>
                        <div>Registered households: <b>{households}</b></div>
                        <div>Households given aid: <b>{householdsServed}</b> {households > 0 ? `/ ${households}` : ''}</div>
                        <div>Distribution records: <b>{distributedCount}</b></div>
                        {households === 0 && (
                          <div style={{ marginTop: '4px', color: '#63625C' }}>
                            {isServed ? 'Aid recorded, but no households are registered.' : 'No households registered yet'}
                          </div>
                        )}
                        {households > 0 && householdsServed === 0 && (
                          <div style={{ marginTop: '4px', color: '#A32D2D' }}>Registered but not yet given aid</div>
                        )}
                        {isServed && !fullyServed && (
                          <div style={{ marginTop: '4px', color: '#8a5a10' }}>
                            {households - householdsServed} household{households - householdsServed === 1 ? '' : 's'} still waiting for aid.
                          </div>
                        )}
                        {fullyServed && (
                          <div style={{ marginTop: '4px', color: '#4A7A2E', fontWeight: 'bold' }}>All registered households served ✓</div>
                        )}
                        {hasDonations && (
                          <div style={{ marginTop: '4px', color: '#2563A8' }}>
                            Donations logged from this barangay: <b>{s.donationCount}</b>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </Popup>

                {showLabel && (
                  <Tooltip
                    permanent
                    direction={labelAbove ? 'top' : 'bottom'}
                    offset={[0, labelAbove ? -10 : 10]}
                    opacity={1}
                    className="map-barangay-label"
                  >
                    {b.name}
                  </Tooltip>
                )}
              </Marker>
            )
          })}

          {showDonors && BARANGAY_POSITIONS.map((b) => {
            const ds = donorStatsByBarangay[normalizeBarangayName(b.name)]
            if (!ds || ds.donationCount === 0) return null

            return (
              <Marker
                key={`donor-${b.name}`}
                position={[b.lat, b.lng]}
                icon={makeDonorIcon()}
                title={`Donors — Brgy. ${b.name}`}
              >
                <Popup className="map-info-popup" autoPanPadding={[12, 12]} maxHeight={150}>
                  <div style={{ fontSize: '12px' }}>
                    <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Brgy. {b.name} — Donors</div>
                    {loading && <div>Loading…</div>}
                    {!loading && (
                      <>
                        <div>Donations from this barangay: <b>{ds.donationCount}</b> ({ds.confirmedCount} confirmed)</div>
                        <div style={{ marginBottom: '6px' }}>Unique donors: <b>{ds.donorKeys.size}</b></div>
                        <div style={{ borderTop: '1px solid #e5e5e0', paddingTop: '4px' }}>
                          {[...ds.entries]
                            .sort((a, c) => new Date(c.createdAt || 0) - new Date(a.createdAt || 0))
                            .map((entry, i) => (
                              <div key={i} style={{ marginBottom: '6px', paddingBottom: '4px', borderBottom: '1px dashed #e5e5e0' }}>
                                <div style={{ fontWeight: 'bold' }}>{entry.donorName}</div>
                                <div>
                                  {entry.item}{entry.quantity ? ` — ${entry.quantity}${entry.unit ? ` ${entry.unit}` : ''}` : ''}
                                </div>
                                <div style={{ color: '#8A8A82' }}>
                                  {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : 'Date not recorded'}
                                </div>
                              </div>
                            ))}
                        </div>
                      </>
                    )}
                  </div>
                </Popup>

                <Tooltip direction="right" offset={[14, -10]} className="map-barangay-label map-barangay-label-donor">
                  Donors · {b.name}
                </Tooltip>
              </Marker>
            )
          })}
        </MapContainer>

        <div className="pointer-events-none absolute right-2 top-2 z-[500] rounded-md bg-white/90 px-2 py-1 text-[10px] font-bold text-ink shadow-sm ring-1 ring-black/5">
          Manolo Fortich only
        </div>
      </div>
    </div>
  )
}
