import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import Badge from '../../components/ui/Badge.jsx'
import Faq from '../../components/ui/Faq.jsx'
import PasswordSecurityCard from '../../components/PasswordSecurityCard.jsx'
import ClaimQr from '../../components/ClaimQr.jsx'
import NotificationBell from '../../components/ui/NotificationBell.jsx'
import ThemeToggle from '../../components/ui/ThemeToggle.jsx'
import ColorPicker from '../../components/ui/ColorPicker.jsx'
import BeneficiaryClaimForm from './BeneficiaryClaimForm.jsx'
import PrivacySettings from './PrivacySettings.jsx'
import { supabase } from '../../lib/supabase.js'
import { RELATIONS, SEX_OPTIONS } from '../../lib/familyOptions.js'
import { getLocalUser } from '../../lib/offlineQueue.js'
import { fetchBeneficiaryAid } from '../../lib/beneficiaryAid.js'
import { aidStatus } from '../../lib/aidStatus.js'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}
const icons = {
  check: <><circle cx="12" cy="12" r="9" /><path d="M8.5 12.5l2.5 2.5 5-5" /></>,
  pin: <><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  warn: <><path d="M10.3 3.9 1.8 18a1.5 1.5 0 0 0 1.3 2.3h17.8a1.5 1.5 0 0 0 1.3-2.3L13.7 3.9a1.5 1.5 0 0 0-2.6 0z" /><path d="M12 9v4" /><path d="M12 17h.01" /></>,
  home: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /><path d="M12 7v5l3 2" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2.1z" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.2-3 4" /><path d="M12 17h.01" /></>,
  shield: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
  gift: <><path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" /><path d="M2 7h20v5H2z" /><path d="M12 22V7" /><path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" /><path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  inbox: <><path d="M3 13l3-8h12l3 8" /><path d="M3 13v6h18v-6h-5l-1 2h-6l-1-2z" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 19h2v2h-2z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
}

const PH_MOBILE = /^(09|\+639)\d{9}$/

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
function fmtDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

const AID_ACCENTS = ['var(--beneficiary)', '#2f855a', '#0e7490', '#b7791f']

const HELP_STEPS = [
  { icon: 'history', title: 'Check aid history', text: 'See received items and dates.' },
  { icon: 'phone', title: 'Report missing aid', text: 'Ask your barangay office or MSWDO.' },
  { icon: 'user', title: 'Keep details current', text: 'Update your contact details.' },
  { icon: 'lock', title: 'Protect your account', text: 'Do not share your password.' },
  { icon: 'qr', title: 'Show your QR', text: 'Show it when collecting aid.' },
]

const HELP_FAQ = [
  {
    q: 'A distribution is missing. What should I do?',
    a: 'Tell the MSWDO the item, date, and household head name.',
  },
  {
    q: 'Why do I get a QR code for my aid?',
    a: 'Staff generate it after verification. Show it when collecting aid.',
  },
  {
    q: 'Can I change my household head or barangay here?',
    a: 'No. Ask the MSWDO or barangay office to correct official records.',
  },
  {
    q: 'What if I forget my password?',
    a: 'Ask the MSWDO to reset it, then set a new password in Security.',
  },
  {
    q: 'Is my information safe?',
    a: 'Yes. Your details are visible only to you and MSWDO staff.',
  },
]

const STATUS_GUIDE = [
  { title: 'Ready to claim', tone: 'transit', text: 'Show your QR to collect the item.' },
  { title: 'Released', tone: 'confirmed', text: 'Staff scanned your QR and gave the aid.' },
  { title: 'Pending', tone: 'pending', text: 'Older entry still being checked.' },
]

const tabTitles = {
  overview: 'Beneficiary dashboard',
  claim: 'My aid & QR',
  settings: 'Settings',
  help: 'Help & guide',
}

const SETTINGS_SECTIONS = [
  { key: 'profile', label: 'Profile' },
  { key: 'security', label: 'Security' },
  { key: 'privacy', label: 'Privacy' },
  { key: 'appearance', label: 'Appearance' },
]

export default function BeneficiaryDashboard() {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  const initialTab = params.get('tab')
  const initialSection = params.get('section')
  const [household, setHousehold] = useState(null)
  const [userId, setUserId] = useState(null)
  const [email, setEmail] = useState('')
  const [signupUsername, setSignupUsername] = useState('')
  const [lastSignIn, setLastSignIn] = useState(null)
  const [aid, setAid] = useState([])
  const [aidLoading, setAidLoading] = useState(true)
  const [flags, setFlags] = useState([]) // notes the household sent to the MSWDO
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState(() => {
    if (['claim', 'settings', 'help'].includes(initialTab)) return initialTab
    // Old links to the Profile and Security tabs now open Settings.
    if (['profile', 'security'].includes(initialTab)) return 'settings'
    return 'overview'
  }) // 'overview' | 'claim' | 'settings' | 'help'
  const [settingsTab, setSettingsTab] = useState(() => {
    if (SETTINGS_SECTIONS.some((s) => s.key === initialSection)) return initialSection
    if (initialTab === 'security') return 'security'
    return 'profile'
  }) // 'profile' | 'security' | 'appearance'

  function openSettings(section = 'profile') {
    setSettingsTab(section)
    setTab('settings')
  }
  const [form, setForm] = useState({ username: '', phone: '', address: '', alt_name: '', alt_phone: '' })
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [toast, setToast] = useState(null) // { type: 'ok' | 'err', text }
  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const fileRef = useRef(null)
  const navigate = useNavigate()

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/beneficiary/login')
  }

  function askLogout() {
    setLogoutConfirm(true)
  }

  useEffect(() => {
    if (!logoutConfirm) return
    function onKeyDown(event) {
      if (event.key === 'Escape') setLogoutConfirm(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [logoutConfirm])

  function fillForm(h) {
    setForm({
      username: h?.username || '',
      phone: h?.phone || h?.contact_number || '',
      address: h?.address || h?.permanent_address || '',
      alt_name: h?.alt_contact_name || '',
      alt_phone: h?.alt_contact_phone || '',
    })
  }

  async function refreshAid(id = userId, house = household) {
    if (!id) return
    setAidLoading(true)
    try {
      const rows = await fetchBeneficiaryAid(id, house)
      setAid(rows)
    } catch {
      setAid([])
    } finally {
      setAidLoading(false)
    }
  }

  // Staff can assign or release aid while this dashboard is open. Keep the
  // latest refresh function in a ref so the realtime listener never goes stale.
  const refreshAidRef = useRef(refreshAid)
  useEffect(() => { refreshAidRef.current = refreshAid })

  useEffect(() => {
    if (!userId) return undefined
    let alive = true
    const reloadAid = () => { if (alive) refreshAidRef.current(userId) }

    const channel = supabase
      .channel(`beneficiary-aid-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'distributions', filter: `household_id=eq.${userId}` },
        reloadAid
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'beneficiaries', filter: `id=eq.${userId}` },
        async () => {
          const { data } = await supabase
            .from('beneficiaries')
            .select('*')
            .eq('id', userId)
            .maybeSingle()
          if (!alive) return
          setHousehold(data)
          fillForm(data)
          reloadAid()
        }
      )
      .subscribe()

    const onFocus = () => reloadAid()
    const onVisible = () => { if (document.visibilityState === 'visible') reloadAid() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      alive = false
      supabase.removeChannel(channel)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId])

  async function refreshHousehold() {
    if (!userId) return null
    const { data } = await supabase
      .from('beneficiaries')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    setHousehold(data)
    fillForm(data)
    return data
  }

  async function handleRegistrationDone(savedUsername) {
    if (savedUsername) setSignupUsername(savedUsername)
    const saved = await refreshHousehold()
    if (saved) notify('ok', 'Household profile saved. The MSWDO will review it and assign your aid here.')
  }

  useEffect(() => {
    async function load() {
      const localUser = await getLocalUser() // works offline too
      if (!localUser) {
        setLoading(false)
        setAidLoading(false)
        return
      }
      setUserId(localUser.id)
      setEmail(localUser.email || '')
      setSignupUsername(localUser.user_metadata?.username || '')
      setLastSignIn(localUser.last_sign_in_at || null)

      const { data: householdData } = await supabase
        .from('beneficiaries')
        .select('*')
        .eq('id', localUser.id)
        .maybeSingle()
      setHousehold(householdData)
      fillForm(householdData)
      setLoading(false)

      await loadFlags(localUser.id)
      await refreshAid(localUser.id, householdData)
    }
    load()
  }, [])

  function notify(type, text) {
    setToast({ type, text })
    window.setTimeout(() => setToast(null), 3500)
  }

  async function loadFlags(id = userId) {
    if (!id) return
    const { data } = await supabase
      .from('donation_flags')
      .select('*')
      .eq('beneficiary_id', id)
      .neq('status', 'archived')
      .order('created_at', { ascending: false })
    setFlags(data || [])
  }

  async function handleSave(e) {
    e.preventDefault()
    const username = form.username.trim()
    const phone = form.phone.trim().replace(/\s|-/g, '')
    const address = form.address.trim()
    const altName = form.alt_name.trim()
    const altPhone = form.alt_phone.trim().replace(/\s|-/g, '')

    if (username && username.length < 3) return notify('err', 'Username must be at least 3 characters.')
    if (phone && !PH_MOBILE.test(phone)) return notify('err', 'Enter a valid mobile number (09XXXXXXXXX).')
    if (altPhone && !PH_MOBILE.test(altPhone)) return notify('err', 'Enter a valid emergency contact number (09XXXXXXXXX).')
    if (altPhone && !altName) return notify('err', 'Enter the name of your emergency contact.')

    setSaving(true)

    // Save the display name in the auth user metadata as well. This needs no
    // database column, so the dashboard shows it even before the Supabase
    // migration is applied. RLS still protects all household data.
    const { error: metaError } = await supabase.auth.updateUser({
      data: { username: username || null },
    })
    if (!metaError) setSignupUsername(username)

    let usernameSkipped = false
    const baseFields = {
      username: username || null,
      alt_contact_name: altName || null,
      alt_contact_phone: altPhone || null,
    }

    // The admin registry reads `contact_number` / `permanent_address`, while
    // older beneficiary screens used `phone` / `address`. Write both so the
    // staff and the household always see the same details.
    let payload = {
      ...baseFields,
      phone: phone || null,
      contact_number: phone || null,
      address: address || null,
      permanent_address: address || null,
    }

    let { data, error } = await supabase
      .from('beneficiaries')
      .update(payload)
      .eq('id', userId)
      .select()
      .maybeSingle()

    // If this deployment only has the canonical columns, retry without the
    // legacy aliases instead of failing the whole save.
    if (error?.code === '42703') {
      payload = {
        ...baseFields,
        contact_number: phone || null,
        permanent_address: address || null,
      }
      ;({ data, error } = await supabase
        .from('beneficiaries')
        .update(payload)
        .eq('id', userId)
        .select()
        .maybeSingle())
    }

    // The username column comes from a Supabase migration. If it has not been
    // applied yet, still let the household save their other details.
    if (error?.code === '42703') {
      ;({ data, error } = await supabase
        .from('beneficiaries')
        .update({
          contact_number: phone || null,
          permanent_address: address || null,
        })
        .eq('id', userId)
        .select()
        .maybeSingle())
      if (!error) usernameSkipped = true
    }

    setSaving(false)

    if (error) return notify('err', 'Could not save changes. Try again.')
    setHousehold(data)
    if (data) fillForm(data)
    else setForm((f) => ({ ...f, username }))
    if (usernameSkipped) setForm((f) => ({ ...f, username }))
    notify(
      usernameSkipped ? 'err' : 'ok',
      usernameSkipped
        ? 'Saved. Your username is now shown on the dashboard.'
        : 'Profile updated.'
    )
  }

  async function handleAvatar(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return notify('err', 'Please choose an image file.')
    if (file.size > 2 * 1024 * 1024) return notify('err', 'Image must be 2 MB or smaller.')

    setUploading(true)
    const ext = file.name.split('.').pop()
    const path = `${userId}/avatar-${Date.now()}.${ext}`
    const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })
    if (upErr) {
      setUploading(false)
      return notify('err', 'Upload failed. Try again.')
    }
    const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path)
    const { data, error } = await supabase
      .from('beneficiaries')
      .update({ avatar_url: pub.publicUrl })
      .eq('id', userId)
      .select()
      .maybeSingle()
    setUploading(false)

    if (error) return notify('err', 'Could not save photo.')
    setHousehold(data)
    notify('ok', 'Photo updated.')
  }

  const displayName = household?.username || signupUsername || household?.household_head || 'My household'
  const memberSince = household?.created_at
  const verified = household?.verification_status === 'verified'
  const assignedAid = aid.filter((r) => (r.status || 'confirmed') === 'confirmed' && !r.archived_at)
  const readyAid = assignedAid.filter((r) => !r.released_at)
  const totalAid = assignedAid.length

  function AvatarView({ xl = false }) {
    return household?.avatar_url ? (
      <img
        src={household.avatar_url}
        alt=""
        className={`${xl ? 'h-24 w-24' : 'h-16 w-16'} shrink-0 rounded-full border-2 border-white/80 object-cover`}
      />
    ) : (
      <Avatar name={household?.household_head || 'Beneficiary'} size="lg" />
    )
  }

  const statCards = [
    { label: 'Aid assigned', value: aidLoading ? '…' : totalAid, icon: 'gift', accent: 'var(--beneficiary)', tab: 'claim', hint: 'My aid & QR' },
    { label: 'Ready to claim', value: aidLoading ? '…' : readyAid.length, icon: 'clock', accent: '#b7791f', small: true, tab: 'claim', hint: 'My aid & QR' },
    { label: 'Household members', value: household?.household_size ?? '—', icon: 'users', accent: '#0e7490', tab: 'settings', section: 'profile', hint: 'Settings · Profile' },
    { label: 'Barangay', value: household?.barangay || '—', icon: 'pin', accent: '#2f855a', small: true, tab: 'settings', section: 'profile', hint: 'Settings · Profile' },
  ]

  const navItem = (active) =>
    `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all duration-150 ${
      active
        ? 'bg-beneficiary text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_14px_-8px_rgba(29,95,168,0.9)] ring-1 ring-white/10'
        : 'text-white/70 hover:bg-white/10 hover:text-white'
    }`

  return (
    <div className="role-beneficiary min-h-screen overflow-x-hidden bg-cream">
      {/* Sidebar — desktop only. Phones use the bottom navigation below. */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-white/10 bg-navy text-white shadow-2xl lg:flex">
        <div className="border-b border-white/10 px-5 py-5">
          <div className="text-lg font-bold">BantayAyuda</div>
          <div className="text-xs text-white/60">Manolo Fortich</div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          <button className={navItem(tab === 'overview')} onClick={() => setTab('overview')}>
            <Icon path={icons.home} className="h-4 w-4" /> Overview
          </button>
          <Link to="/beneficiary/history" className={navItem(false)}>
            <Icon path={icons.history} className="h-4 w-4" /> Aid history
          </Link>
          <button className={navItem(tab === 'claim')} onClick={() => setTab('claim')}>
            <Icon path={icons.qr} className="h-4 w-4" /> My aid &amp; QR
          </button>
          <button className={navItem(tab === 'settings')} onClick={() => setTab('settings')}>
            <Icon path={icons.settings} className="h-4 w-4" /> Settings
          </button>
          <button className={navItem(tab === 'help')} onClick={() => setTab('help')}>
            <Icon path={icons.help} className="h-4 w-4" /> Help &amp; guide
          </button>
        </nav>

        <div className="border-t border-white/10 px-4 py-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-beneficiary px-3 py-1 text-xs font-bold ring-1 ring-white/15">
            <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
            Beneficiary
          </span>
          <button onClick={askLogout} className="mt-3 flex w-full items-center gap-3 rounded-xl px-1 py-2 text-sm font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white">
            <Icon path={icons.logout} className="h-4 w-4" /> Log out
          </button>
        </div>
      </aside>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed left-4 right-4 top-4 z-[60] rounded-lg px-4 py-3 text-sm font-semibold shadow-lg sm:left-auto sm:max-w-sm ${
            toast.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Log out confirmation */}
      {logoutConfirm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-title"
          onClick={() => setLogoutConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                <Icon path={icons.logout} className="h-5 w-5" />
              </span>
              <div>
                <h2 id="logout-title" className="text-base font-bold text-ink">Log out?</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  You will need to sign in again to view your household record and aid.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setLogoutConfirm(false)}
                className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-bold text-ink transition hover:bg-black/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
              >
                Yes, log out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main */}
      <main className="pb-28 lg:pl-64 lg:pb-10">
        <div className="mx-auto max-w-5xl px-3 pt-4 sm:px-4 sm:pt-6">
          {/* Hero banner — hidden on Settings so the page starts right at the
              settings controls and the log out button stays easy to reach. */}
          {tab !== 'settings' && (
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1e4a7a] to-[#0b2545] p-4 text-white shadow-[0_10px_30px_-14px_rgba(11,37,69,0.7)] ring-1 ring-inset ring-white/10 sm:p-6">
              <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10" />
              <div className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-beneficiary/20" />
              {/* Bell + log out live inside the header: pinned top-right on
                  phones so they stay visible without a separate bar. */}
              <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5 sm:hidden">
                <NotificationBell
                  userId={userId}
                  tone="dark"
                  accent="var(--beneficiary)"
                  onNew={(n) => notify('ok', n.title)}
                />
                <button
                  type="button"
                  onClick={askLogout}
                  aria-label="Log out"
                  title="Log out"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white transition hover:bg-white/20"
                >
                  <Icon path={icons.logout} className="h-4 w-4" />
                </button>
              </div>
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3 pr-40 sm:gap-4 sm:pr-0">
                  <AvatarView />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white/75">{tabTitles[tab]}</p>
                    <h1 className="truncate text-lg font-extrabold sm:text-2xl">{loading ? 'Loading…' : displayName}</h1>
                    <p className="truncate text-xs text-white/70 sm:text-sm">
                      {household?.barangay ? `Brgy. ${household.barangay} · ` : ''}{email}
                    </p>
                  </div>
                </div>
                <div className="flex w-full flex-col items-end gap-2 text-right sm:w-auto">
                  <div className="flex items-center gap-2">
                    <div className="hidden sm:block">
                      <NotificationBell
                        userId={userId}
                        tone="dark"
                        accent="var(--beneficiary)"
                        onNew={(n) => notify('ok', n.title)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={askLogout}
                      aria-label="Log out"
                      title="Log out"
                      className="hidden h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white transition hover:bg-white/20 sm:inline-flex"
                    >
                      <Icon path={icons.logout} className="h-4 w-4" />
                    </button>
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold ${
                      verified ? 'border-white/20 bg-white/10 text-white/90' : 'border-warn-bg bg-warn-bg/25 text-white'
                    }`}>
                      <Icon path={icons.shield} className="h-3 w-3" />
                      {verified ? 'Verified household' : 'For verification'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ───────── Overview ───────── */}
          {tab === 'overview' && (
            <>
              {!loading && householdNeedsDetails(household) && (
                <FinishRegistration
                  userId={userId}
                  email={email}
                  username={signupUsername}
                  household={household}
                  onDone={handleRegistrationDone}
                />
              )}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-5 sm:gap-4 lg:grid-cols-4">
                {statCards.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => (s.section ? openSettings(s.section) : setTab(s.tab))}
                    aria-label={`${s.label}: ${s.value}. Open ${s.hint}.`}
                    title={`Open ${s.hint}`}
                    className="app-stat-card group p-3 pt-4 sm:p-5"
                    style={{ borderTop: `4px solid ${s.accent}` }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold leading-tight text-faint sm:text-xs">{s.label}</div>
                        <div className={`mt-1 truncate font-bold text-ink ${s.small ? 'text-sm sm:text-base' : 'text-lg sm:text-2xl'}`}>
                          {loading ? '…' : s.value}
                        </div>
                      </div>
                      <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/5 transition group-hover:bg-black/10 sm:flex" style={{ color: s.accent }}>
                        <Icon path={icons[s.icon]} className="h-5 w-5" />
                      </div>
                    </div>
                    <div
                      className="mt-1.5 text-[10px] font-bold opacity-70 transition group-hover:opacity-100"
                      style={{ color: s.accent }}
                    >
                      Open {s.hint} →
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                {/* Recent aid */}
                <Card className="overflow-hidden p-0 lg:col-span-2">
                  <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5 sm:py-4">
                    <div>
                      <h2 className="text-sm font-bold text-ink">Recent aid</h2>
                      <p className="text-xs text-faint">The latest items assigned to your household</p>
                    </div>
                    <Link to="/beneficiary/history" className="shrink-0 text-xs font-bold text-beneficiary hover:underline">
                      View all →
                    </Link>
                  </div>

                  {aidLoading ? (
                    <div className="space-y-2 p-3 sm:p-4">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="h-16 animate-pulse rounded-xl bg-line-soft" />
                      ))}
                    </div>
                  ) : aid.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 p-8 text-center">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/5 text-faint">
                        <Icon path={icons.inbox} className="h-5 w-5" />
                      </span>
                      <p className="text-sm font-bold text-ink">No aid recorded yet</p>
                      <p className="max-w-sm text-xs text-faint">Assigned aid will appear here.</p>
                    </div>
                  ) : (
                    <div className="space-y-2 p-3 sm:p-4">
                      {aid.slice(0, 3).map((r, i) => (
                        <button
                          key={r.id || i}
                          type="button"
                          onClick={() => navigate('/beneficiary/history')}
                          title="Open my aid history"
                          className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft px-3 py-3 text-left transition hover:border-beneficiary-border hover:bg-black/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-beneficiary/40"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/5"
                              style={{ color: AID_ACCENTS[i % AID_ACCENTS.length] }}
                            >
                              <Icon path={icons.gift} className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-ink">{r.item || 'Aid item'}</div>
                              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                                <span>{r.quantity} {r.unit || ''}</span>
                                <span>·</span>
                                <span>{fmtDate(r.created_at)}</span>
                              </div>
                              {r.serial_number && (
                                <div className="mt-0.5 font-mono text-[10px] text-faint">{r.serial_number}</div>
                              )}
                            </div>
                          </div>
                          <Badge tone={aidStatus(r).tone}>{aidStatus(r).label}</Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Quick actions + household snapshot */}
                <div className="space-y-4">
                  <Card className="p-4">
                    <h2 className="text-sm font-bold text-ink">Quick actions</h2>
                    <div className="mt-3 space-y-1">
                      <Link
                        to="/beneficiary/history"
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink transition hover:bg-black/5"
                      >
                        <span className="flex items-center gap-2">
                          <Icon path={icons.history} className="h-4 w-4 text-beneficiary" /> View aid history
                        </span>
                        <Icon path={icons.chevronRight} className="h-3.5 w-3.5 text-faint" />
                      </Link>
                      <button
                        onClick={() => setTab('claim')}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink transition hover:bg-black/5"
                      >
                        <span className="flex items-center gap-2">
                          <Icon path={icons.qr} className="h-4 w-4 text-beneficiary" /> View my aid &amp; QR
                        </span>
                        <Icon path={icons.chevronRight} className="h-3.5 w-3.5 text-faint" />
                      </button>
                      <button
                        onClick={() => openSettings('profile')}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink transition hover:bg-black/5"
                      >
                        <span className="flex items-center gap-2">
                          <Icon path={icons.user} className="h-4 w-4 text-beneficiary" /> Update my profile
                        </span>
                        <Icon path={icons.chevronRight} className="h-3.5 w-3.5 text-faint" />
                      </button>
                      <button
                        onClick={() => openSettings('security')}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink transition hover:bg-black/5"
                      >
                        <span className="flex items-center gap-2">
                          <Icon path={icons.lock} className="h-4 w-4 text-beneficiary" /> Password &amp; security
                        </span>
                        <Icon path={icons.chevronRight} className="h-3.5 w-3.5 text-faint" />
                      </button>
                      <button
                        onClick={() => setTab('help')}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-ink transition hover:bg-black/5"
                      >
                        <span className="flex items-center gap-2">
                          <Icon path={icons.help} className="h-4 w-4 text-beneficiary" /> Help &amp; guide
                        </span>
                        <Icon path={icons.chevronRight} className="h-3.5 w-3.5 text-faint" />
                      </button>
                    </div>
                  </Card>

                  <Card className="p-4">
                    <h2 className="text-sm font-bold text-ink">Household snapshot</h2>
                    <div className="mt-3 space-y-2.5 text-xs">
                      <div className="flex items-start gap-2">
                        <Icon path={icons.user} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Household head</div>
                          <div className="truncate font-semibold text-ink">{household?.household_head || '—'}</div>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Icon path={icons.pin} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Barangay</div>
                          <div className="font-semibold text-ink">{household?.barangay || '—'}</div>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Icon path={icons.users} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Members</div>
                          <div className="font-semibold text-ink">{household?.household_size ?? '—'}</div>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => openSettings('profile')}
                      className="mt-3 w-full rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink transition hover:bg-black/5"
                    >
                      View full profile
                    </button>
                  </Card>
                </div>
              </div>

              {/* Verification + help */}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Card className={`border-2 p-4 sm:p-5 ${verified ? 'border-beneficiary-border' : 'border-warn-border'}`}>
                  <div className="mb-2 flex items-center gap-2">
                    <span className={`flex h-8 w-8 items-center justify-center rounded-full ${verified ? 'bg-beneficiary-light text-beneficiary-dark' : 'bg-warn-bg text-warn-text'}`}>
                      <Icon path={verified ? icons.check : icons.clock} className="h-4 w-4" />
                    </span>
                    <div className="text-sm font-bold text-ink">
                      {verified ? 'Your household is verified' : 'Waiting for verification'}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-faint">
                    {verified
                      ? totalAid > 0
                        ? `${totalAid} aid assigned. Show your QR at the distribution table.`
                        : 'Verified. Your aid will appear here.'
                      : 'Keep your details up to date. Your aid and QR appear after verification.'}
                  </p>
                  {memberSince && (
                    <div className="mt-3 border-t border-line-soft pt-3 text-xs text-faint">
                      Member since <span className="font-bold text-ink">{fmtDate(memberSince)}</span>
                    </div>
                  )}
                </Card>

                <Card className="border border-warn-border bg-warn-bg p-4 sm:p-5">
                  <div className="mb-1 flex items-center gap-2 text-xs font-bold text-warn-text">
                    <Icon path={icons.warn} className="h-4 w-4" />
                    Missing something?
                  </div>
                  <p className="text-xs leading-relaxed text-warn-text">
                    If a distribution is not listed, report it to your barangay office or the MSWDO so they can
                    check the record.
                  </p>
                  <button
                    onClick={() => setTab('help')}
                    className="mt-3 rounded-lg bg-warn-text px-3 py-1.5 text-xs font-bold text-white transition hover:opacity-90"
                  >
                    Get help
                  </button>
                </Card>
              </div>
              {readyAid.length > 0 && (
                <Card className="mt-4 p-4 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-ink">Ready to claim — show your QR</h2>
                      <p className="text-xs text-faint">Staff scan this at the distribution table to confirm and release your aid.</p>
                    </div>
                    <button
                      onClick={() => setTab('claim')}
                      className="text-xs font-bold text-beneficiary-dark hover:underline"
                    >
                      View my aid &amp; QR →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-4">
                    {readyAid.slice(0, 3).map((r) => (
                      <div key={r.id} className="rounded-xl border border-line-soft p-2">
                        <ClaimQr code={r.serial_number} size={104} />
                        <div className="mt-1 text-center text-[10px] text-faint">{r.item}</div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}

          {/* ───────── My aid & QR ───────── */}
          {tab === 'claim' && (
            <>
              {!loading && householdNeedsDetails(household) && (
                <FinishRegistration
                  userId={userId}
                  email={email}
                  username={signupUsername}
                  household={household}
                  onDone={handleRegistrationDone}
                />
              )}
              <BeneficiaryClaimForm household={household} aid={aid} loading={aidLoading} />
            </>
          )}

          {/* ───────── Settings ───────── */}
          {tab === 'settings' && (
            <div className="mt-4 space-y-4 sm:mt-5">
              <div className="flex gap-1 rounded-xl border border-line bg-white p-1">
                {SETTINGS_SECTIONS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setSettingsTab(s.key)}
                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
                      settingsTab === s.key ? 'bg-beneficiary text-white shadow-sm' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {settingsTab === 'profile' && (
                <div className="space-y-4">
              {/* Photo */}
              <Card className="p-4 sm:p-6">
                <h2 className="mb-1 text-sm font-bold text-ink">Profile photo</h2>
                <p className="mb-4 text-xs text-faint">A photo helps staff recognise your household record.</p>
                <div className="flex flex-wrap items-center gap-4 sm:gap-5">
                  <AvatarView xl />
                  <div>
                    <input ref={fileRef} type="file" accept="image/*" onChange={handleAvatar} className="hidden" />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="inline-flex items-center gap-2 rounded-lg bg-beneficiary px-4 py-2 text-sm font-bold text-white hover:bg-beneficiary-dark disabled:opacity-60"
                    >
                      <Icon path={icons.camera} className="h-4 w-4" />
                      {uploading ? 'Uploading…' : 'Change photo'}
                    </button>
                    <p className="mt-2 text-xs text-faint">JPG or PNG, up to 2 MB.</p>
                  </div>
                </div>
              </Card>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => openSettings('security')}
                  className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-bold text-ink hover:border-beneficiary">
                  Security &amp; password →
                </button>
                <button type="button" onClick={() => setTab('help')}
                  className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-bold text-ink hover:border-beneficiary">
                  Help &amp; guide →
                </button>
              </div>

              {/* Household fill-up is always reachable here, even after signup
                  already created the registry row. */}
              {!loading && (
                <FinishRegistration
                  userId={userId}
                  email={email}
                  username={signupUsername}
                  household={household}
                  onDone={handleRegistrationDone}
                />
              )}

              {/* Details + emergency contact (one Save button) */}
              <form onSubmit={handleSave} className="space-y-4">
                <Card className="p-4 sm:p-6">
                  <h2 className="mb-1 text-sm font-bold text-ink">Your details</h2>
                  <p className="mb-4 text-xs text-faint">These help your barangay office contact you when aid is available.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Username" hint="Shown on your dashboard.">
                      <input
                        value={form.username}
                        onChange={(e) => setForm({ ...form, username: e.target.value })}
                        maxLength={30}
                        placeholder="e.g. jeanrose"
                        className="input-base"
                      />
                    </Field>
                    <Field label="Mobile number" hint="Used by your barangay office to contact you.">
                      <input
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        inputMode="tel"
                        placeholder="09XXXXXXXXX"
                        className="input-base"
                      />
                    </Field>
                    <div className="sm:col-span-2">
                      <Field label="Home address" hint="Purok / sitio / street, so aid can reach you.">
                        <textarea
                          value={form.address}
                          onChange={(e) => setForm({ ...form, address: e.target.value })}
                          rows={3}
                          maxLength={200}
                          placeholder="Purok 3, Sitio Centro"
                          className="input-base"
                        />
                      </Field>
                    </div>
                  </div>
                </Card>

                <Card className="p-4 sm:p-6">
                  <div className="mb-1 flex items-center gap-2">
                    <Icon path={icons.phone} className="h-4 w-4 text-beneficiary" />
                    <h2 className="text-sm font-bold text-ink">Emergency contact</h2>
                  </div>
                  <p className="mb-4 text-xs text-faint">
                    Someone the barangay office can reach if they cannot contact you, for example during a disaster.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Contact name">
                      <input
                        value={form.alt_name}
                        onChange={(e) => setForm({ ...form, alt_name: e.target.value })}
                        maxLength={60}
                        placeholder="e.g. Maria Santos (sister)"
                        className="input-base"
                      />
                    </Field>
                    <Field label="Contact mobile number">
                      <input
                        value={form.alt_phone}
                        onChange={(e) => setForm({ ...form, alt_phone: e.target.value })}
                        inputMode="tel"
                        placeholder="09XXXXXXXXX"
                        className="input-base"
                      />
                    </Field>
                  </div>
                </Card>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
                  <button
                    type="button"
                    onClick={() => fillForm(household)}
                    className="rounded-lg px-4 py-2.5 text-sm font-semibold text-faint hover:text-ink"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-beneficiary px-5 py-2.5 text-sm font-bold text-white hover:bg-beneficiary-dark disabled:opacity-60"
                  >
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>

              {/* Locked fields */}
              <Card className="p-4 sm:p-6">
                <h2 className="mb-1 text-sm font-bold text-ink">Registered information</h2>
                <p className="mb-4 text-xs text-faint">
                  These are tied to your aid record. To change them, visit your barangay office or the MSWDO.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Household head">
                    <input value={household?.household_head || ''} disabled className="input-base opacity-70" />
                  </Field>
                  <Field label="Email (used to log in)">
                    <input value={email} disabled className="input-base opacity-70" />
                  </Field>
                  <Field label="Barangay">
                    <input value={household?.barangay ? `Brgy. ${household.barangay}` : ''} disabled className="input-base opacity-70" />
                  </Field>
                  <Field label="Household members">
                    <input value={household?.household_size ?? ''} disabled className="input-base opacity-70" />
                  </Field>
                </div>
              </Card>

              {/* Security shortcut so the profile page can jump straight to password settings */}
              <Card className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-beneficiary-light text-beneficiary-dark">
                    <Icon path={icons.lock} className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-ink">Password &amp; sign-in</div>
                    <div className="text-xs text-faint">Change your password or sign out of other devices.</div>
                  </div>
                </div>
                <button
                  onClick={() => openSettings('security')}
                  className="rounded-lg border border-line bg-white px-4 py-2 text-xs font-bold text-ink transition hover:border-beneficiary hover:bg-beneficiary-light"
                >
                  Open security
                </button>
              </Card>
                </div>
              )}

              {settingsTab === 'security' && (
                <div className="space-y-4">
              <Card className="p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-beneficiary-light text-beneficiary-dark">
                    <Icon path={icons.shield} className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-ink">Login email</div>
                    <div className="truncate text-xs text-faint">{email || '—'}</div>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-faint">
                  Used to sign in. Ask the MSWDO to change it.
                </p>
              </Card>

              <PasswordSecurityCard
                email={email}
                lastSignIn={lastSignIn}
                accent="var(--beneficiary)"
                onSignOutAll={() => navigate('/beneficiary/login')}
              />

              <Card className="p-4 sm:p-5">
                <h2 className="text-sm font-bold text-ink">Staying safe</h2>
                <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
                  <li>• Never share your password with anyone, even someone claiming to be from the office.</li>
                  <li>• Use a password you do not use on other websites.</li>
                  <li>• Always log out when using a shared phone or computer.</li>
                </ul>
              </Card>
                </div>
              )}

              {settingsTab === 'privacy' && (
                <PrivacySettings
                  userId={userId}
                  email={email}
                  household={household}
                  aid={aid}
                  flags={flags}
                />
              )}

              {settingsTab === 'appearance' && (
                <div className="space-y-4">
                  <Card className="p-4 sm:p-6">
                    <h2 className="text-sm font-bold text-ink">Appearance</h2>
                    <p className="mb-4 text-xs text-faint">Choose how your dashboard looks. The setting is saved to your account only.</p>
                    <ThemeToggle accent="var(--beneficiary)" userId={userId} />
                    <p className="mt-2 text-[11px] leading-relaxed text-faint">
                      Your light/dark choice is saved to your account on this browser and applies to your
                      beneficiary dashboard only — other beneficiaries are not affected.
                    </p>

                    <div className="mt-5 border-t border-line-soft pt-4">
                      <h3 className="text-xs font-bold text-ink">Accent color</h3>
                      <p className="mb-3 text-[11px] leading-relaxed text-faint">
                        Used for buttons, links, and highlights in your portal. Pick a preset or choose your own.
                      </p>
                      <ColorPicker />
                    </div>
                  </Card>
                </div>
              )}
            </div>
          )}

          {/* ───────── Help ───────── */}
          {tab === 'help' && (
            <div className="mt-4 space-y-4 sm:mt-5">
              <Card className="overflow-hidden p-0">
                <div className="relative overflow-hidden bg-gradient-to-br from-[#1e4a7a] to-[#0b2545] px-4 py-6 text-white sm:px-6">
                  <div className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/10" />
                  <div className="relative">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9cc3e8]">Help &amp; guide</p>
                    <h2 className="mt-1 text-xl font-extrabold">Using your beneficiary dashboard</h2>
                  </div>
                </div>
                <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
                  {HELP_STEPS.map((step) => (
                    <div key={step.title} className="rounded-xl border border-line-soft p-4">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-beneficiary-light text-beneficiary-dark">
                        <Icon path={icons[step.icon]} className="h-4 w-4" />
                      </span>
                      <div className="mt-3 text-xs font-bold text-ink">{step.title}</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-faint">{step.text}</p>
                    </div>
                  ))}
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="p-4 sm:p-6">
                  <h2 className="text-sm font-bold text-ink">What the statuses mean</h2>
                  <div className="space-y-3">
                    {STATUS_GUIDE.map((row) => (
                      <div key={row.title} className="rounded-xl border border-line-soft p-3">
                        <Badge tone={row.tone}>{row.title}</Badge>
                        <p className="mt-2 text-xs leading-relaxed text-muted">{row.text}</p>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="p-4 sm:p-6">
                  <h2 className="text-sm font-bold text-ink">Where to get help</h2>
                  <div className="space-y-3 text-xs text-muted">
                    <div className="flex items-start gap-3 rounded-xl border border-line-soft p-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-beneficiary-light text-beneficiary-dark">
                        <Icon path={icons.home} className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="font-bold text-ink">Your barangay office</div>
                        <p className="mt-0.5 leading-relaxed">Missing aid, records, or password help.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl border border-line-soft p-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-beneficiary-light text-beneficiary-dark">
                        <Icon path={icons.shield} className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="font-bold text-ink">MSWDO Manolo Fortich</div>
                        <p className="mt-0.5 leading-relaxed">Official record corrections and account concerns.</p>
                      </div>
                    </div>
                  </div>
                </Card>
              </div>

              <Card className="p-4 sm:p-6">
                <h2 className="mb-1 text-sm font-bold text-ink">Message the MSWDO</h2>
                <p className="mb-4 text-xs text-faint">Send a note to MSWDO staff.</p>

                {flags.length > 0 && (
                  <div className="mb-4 space-y-2">
                    {flags.map((f) => (
                      <div key={f.id} className="rounded-xl border border-line-soft p-3">
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold text-faint">
                          <span>You wrote</span>
                          <span>{fmtDateTime(f.created_at)}</span>
                        </div>
                        <p className="text-xs text-ink">"{f.message}"</p>
                        {f.admin_reply ? (
                          <div className="mt-2 rounded-lg bg-beneficiary-light px-3 py-2 text-xs text-beneficiary-dark">
                            MSWDO reply: "{f.admin_reply}"
                          </div>
                        ) : (
                          <div className="mt-2 text-[10px] font-semibold text-faint">Waiting for a reply.</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <BeneficiaryCommentForm userId={userId} onSubmitted={() => loadFlags(userId)} />
              </Card>

              <Card className="p-4 sm:p-6">
                <h2 className="mb-1 text-sm font-bold text-ink">Frequently asked questions</h2>
                <p className="mb-2 text-xs text-faint">Tap a question to see the answer.</p>
                <Faq items={HELP_FAQ} accent="var(--beneficiary)" />
              </Card>

              <Card className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <div>
                  <div className="text-sm font-bold text-ink">Ready to review your aid?</div>
                  <div className="text-xs text-faint">See your full history.</div>
                </div>
                <Link
                  to="/beneficiary/history"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-beneficiary px-4 py-2 text-xs font-bold text-white transition hover:bg-beneficiary-dark"
                >
                  Open aid history
                  <Icon path={icons.chevronRight} className="h-3.5 w-3.5" />
                </Link>
              </Card>
            </div>
          )}
        </div>
      </main>

      {/* Quick way to open the aid/QR panel on a phone (same action is in the desktop sidebar). */}
      {tab !== 'claim' && household && !loading && (
        <button
          onClick={() => setTab('claim')}
          className="no-print fixed bottom-20 right-4 z-30 flex items-center gap-2 rounded-full bg-beneficiary px-4 py-3 text-xs font-bold text-white shadow-lg transition hover:bg-beneficiary-dark lg:hidden"
        >
          <Icon path={icons.qr} className="h-4 w-4" /> My aid QR
        </button>
      )}

      {/* ── Phone bottom navigation ── */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-white/90 shadow-[0_-8px_24px_-12px_rgba(16,24,40,0.28)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-lg items-stretch" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <button
            onClick={() => setTab('overview')}
            className={`flex flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold transition-colors ${
              tab === 'overview' ? 'text-beneficiary' : 'text-faint'
            }`}
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${tab === 'overview' ? 'bg-beneficiary-light ring-1 ring-beneficiary-border' : 'hover:bg-line-soft'}`}>
              <Icon path={icons.home} className="h-5 w-5" />
            </span>
            <span className="truncate">Overview</span>
          </button>

          <Link
            to="/beneficiary/history"
            className="flex flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold text-faint transition-colors"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl">
              <Icon path={icons.history} className="h-5 w-5" />
            </span>
            <span className="truncate">History</span>
          </Link>

          <button
            onClick={() => setTab('settings')}
            className={`flex flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold transition-colors ${
              tab === 'settings' ? 'text-beneficiary' : 'text-faint'
            }`}
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${tab === 'settings' ? 'bg-beneficiary-light ring-1 ring-beneficiary-border' : 'hover:bg-line-soft'}`}>
              <Icon path={icons.settings} className="h-5 w-5" />
            </span>
            <span className="truncate">Settings</span>
          </button>

          <button
            onClick={() => setTab('help')}
            className={`flex flex-1 flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold transition-colors ${
              tab === 'help' ? 'text-beneficiary' : 'text-faint'
            }`}
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${tab === 'help' ? 'bg-beneficiary-light ring-1 ring-beneficiary-border' : 'hover:bg-line-soft'}`}>
              <Icon path={icons.help} className="h-5 w-5" />
            </span>
            <span className="truncate">Help</span>
          </button>
        </div>
      </nav>
    </div>
  )
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  )
}

/* Send a concern to the MSWDO. It shows up in the admin Reports tab. */
function BeneficiaryCommentForm({ userId, onSubmitted }) {
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(e) {
    e?.preventDefault()
    const text = message.trim()
    if (!text || !userId) return
    setSaving(true)
    setError('')
    setSent(false)
    const { error } = await supabase.from('donation_flags').insert({
      beneficiary_id: userId,
      kind: 'beneficiary',
      message: text,
    })
    setSaving(false)
    if (error) {
      setError(error.message || 'Could not send your message. Try again.')
      return
    }
    setMessage('')
    setSent(true)
    onSubmitted?.()
    window.setTimeout(() => setSent(false), 4000)
  }

  return (
    <form onSubmit={submit}>
      <label className="mb-1.5 block text-xs font-bold text-ink">Your message</label>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={4}
        maxLength={500}
        placeholder="e.g. My household did not receive the rice listed in my record."
        className="w-full resize-none rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none transition focus:border-beneficiary focus:ring-2 focus:ring-beneficiary/20"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-faint">{message.length}/500</span>
        <button
          type="submit"
          disabled={saving || !message.trim()}
          className="rounded-lg bg-beneficiary px-4 py-2 text-xs font-bold text-white transition disabled:opacity-50"
        >
          {saving ? 'Sending…' : 'Send message'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
      {sent && <p className="mt-2 text-xs font-semibold text-beneficiary-dark">Message sent. The MSWDO will reply here.</p>}
    </form>
  )
}

/* Household profile was not created yet — possible when Supabase requires
   email confirmation, or when an older account has no registry row yet. */
const BARANGAYS = [
  'Alae', 'Damilag', 'Dahilayan', 'Dicklum', 'Guilang-guilang', 'Kalugmanan',
  'Lindaban', 'Lingion', 'Lunocan', 'Maluko', 'Mambatangan', 'Mampayag',
  'Minsuro', 'San Miguel', 'Sankanan', 'Santiago', 'Sinaad', 'Tankulan',
  'Ticala', 'Mantibugao', 'Agusan Canyon', 'Sampiano',
]

const emptyMember = { name: '', relation: '', age: '', sex: '' }

/* A household row can exist from signup while still missing the details the
   registry needs. Those accounts should still see the fill-up form. */
function householdNeedsDetails(h) {
  if (!h) return true
  const members = Array.isArray(h.family_members) ? h.family_members.filter((m) => m?.name) : []
  return !h.last_name || !h.first_name || !h.barangay || !(h.permanent_address || h.address) ||
    !Number(h.household_size) || members.length === 0
}

function FinishRegistration({ userId, email, username, household, onDone }) {
  const existing = !!household?.id
  const [form, setForm] = useState({
    username: username || household?.username || '',
    lastName: household?.last_name || '',
    firstName: household?.first_name || '',
    middleName: household?.middle_name || '',
    barangay: household?.barangay || BARANGAYS[0],
    address: household?.permanent_address || household?.address || '',
    contactNumber: household?.contact_number || household?.phone || '',
    is4Ps: !!household?.is_4ps_beneficiary,
  })
  const [members, setMembers] = useState(
    Array.isArray(household?.family_members) && household.family_members.some((m) => m?.name)
      ? household.family_members.map((m) => ({
          name: m.name || '',
          relation: m.relation || '',
          age: m.age ?? '',
          sex: m.sex || '',
        }))
      : [{ ...emptyMember }]
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const familyMembers = members
    .map((m) => ({
      name: m.name.trim(),
      relation: m.relation.trim(),
      age: m.age === '' ? '' : Number(m.age),
      sex: m.sex,
    }))
    .filter((m) => m.name)

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function updateMember(index, field, value) {
    setMembers((rows) => rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)))
  }

  function addMember() {
    setMembers((rows) => [...rows, { ...emptyMember }])
  }

  function removeMember(index) {
    setMembers((rows) => rows.filter((_, i) => i !== index))
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!userId) {
      setError('Your session is not ready. Please log out and sign in again.')
      return
    }

    // Validate here instead of relying on the browser's native bubbles, which
    // can make the button look like it is not responding on mobile.
    const missing = []
    if (!form.lastName.trim()) missing.push('last name')
    if (!form.firstName.trim()) missing.push('first name')
    if (!form.contactNumber.trim()) missing.push('contact number')
    if (!form.address.trim()) missing.push('home address')
    if (familyMembers.length === 0) missing.push('at least one family member (list yourself as head)')
    if (missing.length > 0) {
      setError(`Please fill in: ${missing.join(', ')}.`)
      return
    }

    setSaving(true)
    try {
      const chosenUsername = (form.username.trim() || username || '').trim()
      const householdHead = [form.lastName, form.firstName, form.middleName].filter(Boolean).join(', ')
      const address = form.address.trim()
      const contact = form.contactNumber.trim() || null

      // These are the same fields the staff registry shows and edits, so the
      // household only has to fill them in once here.
      const detailFields = {
        last_name: form.lastName.trim(),
        first_name: form.firstName.trim(),
        middle_name: form.middleName.trim(),
        barangay: form.barangay,
        contact_number: contact,
        phone: contact,
        address: address || null,
        permanent_address: address || null,
        household_size: familyMembers.length,
        family_members: familyMembers,
        is_4ps_beneficiary: !!form.is4Ps,
      }

      let saveError = null

      if (existing) {
        // The signup already made the row — fill in / correct it here instead.
        const { error: updateError } = await supabase
          .from('beneficiaries')
          .update({ household_head: householdHead, username: chosenUsername || null, ...detailFields })
          .eq('id', userId)
        saveError = updateError

        // Older databases may not have all the columns yet — save the basics.
        if (saveError?.code === '42703') {
          const { error: basicError } = await supabase
            .from('beneficiaries')
            .update({
              household_head: householdHead,
              barangay: form.barangay,
              household_size: familyMembers.length,
            })
            .eq('id', userId)
          saveError = basicError
        }
      } else {
        const insertResult = await supabase
          .from('beneficiaries')
          .insert({ id: userId, household_head: householdHead, username: chosenUsername || null, ...detailFields })
        saveError = insertResult.error

        // Older databases may not have all the columns yet — save the basics
        // and try the household details separately instead of blocking.
        let usedFallback = false
        if (saveError?.code === '42703') {
          usedFallback = true
          const basicResult = await supabase.from('beneficiaries').insert({
            id: userId,
            household_head: householdHead,
            barangay: form.barangay,
            household_size: familyMembers.length,
          })
          saveError = basicResult.error
        }
        if (!saveError && usedFallback) {
          const { error: detailError } = await supabase
            .from('beneficiaries')
            .update(detailFields)
            .eq('id', userId)
          if (detailError && detailError.code !== '42703') saveError = detailError
        }
      }
      if (saveError) {
        setError(saveError.message || 'Could not save your household profile. Try again.')
        return
      }

      // This needs no database column, so the username shows on the dashboard.
      if (chosenUsername) {
        await supabase.auth.updateUser({ data: { username: chosenUsername } })
      }
      onDone?.(chosenUsername)
    } catch (err) {
      setError(err?.message || 'Could not save your household profile. Check your connection and try again.')
    } finally {
      // Always re-enable the button, even if a request throws.
      setSaving(false)
    }
  }

  return (
    <Card className="mt-4 border-2 border-beneficiary-border p-4 sm:p-6">
      <h2 className="text-sm font-bold text-ink">
        {existing ? 'Household details for the registry' : 'Finish your registration'}
      </h2>
      <p className="mb-4 text-xs text-faint">
        {existing
          ? 'Check and update your household details.'
          : 'Fill in your household details so MSWDO can verify you.'}
      </p>
      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-warn-bg px-3 py-2 text-xs font-semibold text-warn-text">
          {error}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Username (shown on your dashboard)">
            <input value={form.username} maxLength={30} placeholder="e.g. jeanrose"
              onChange={(e) => update('username', e.target.value)} className="input-base" />
          </Field>
          <Field label="Last name" hint="Surname / apelyido">
            <input required value={form.lastName} placeholder="e.g. Santos"
              onChange={(e) => update('lastName', e.target.value)} className="input-base" />
          </Field>
          <Field label="First name">
            <input required value={form.firstName} placeholder="e.g. Maria"
              onChange={(e) => update('firstName', e.target.value)} className="input-base" />
          </Field>
          <Field label="Middle name" hint="Optional">
            <input value={form.middleName} placeholder="e.g. Cruz"
              onChange={(e) => update('middleName', e.target.value)} className="input-base" />
          </Field>
          <Field label="Barangay">
            <select value={form.barangay} onChange={(e) => update('barangay', e.target.value)} className="input-base">
              {BARANGAYS.map((b) => <option key={b} value={b}>Brgy. {b}</option>)}
            </select>
          </Field>
          <Field label="Contact number">
            <input required inputMode="tel" value={form.contactNumber} placeholder="09XXXXXXXXX"
              onChange={(e) => update('contactNumber', e.target.value)} className="input-base" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Home address" hint="Purok / sitio / street">
              <textarea required rows={3} maxLength={200} value={form.address}
                placeholder="Purok 3, Sitio Centro" onChange={(e) => update('address', e.target.value)}
                className="input-base" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-ink sm:col-span-2">
            <input type="checkbox" checked={form.is4Ps}
              onChange={(e) => update('is4Ps', e.target.checked)} className="h-4 w-4 accent-beneficiary" />
            4Ps beneficiary household
          </label>
        </div>

        <div className="rounded-lg border border-line bg-line-soft/30 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-ink">Family members ({familyMembers.length})</p>
              <p className="text-[11px] text-faint">Include yourself as the head.</p>
            </div>
            <button type="button" onClick={addMember}
              className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-admin-dark hover:border-admin">
              + Add member
            </button>
          </div>
          <div className="space-y-2">
            {members.map((m, i) => (
              <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1.2fr_.7fr_.9fr_auto]">
                <input required placeholder="Full name" value={m.name}
                  onChange={(e) => updateMember(i, 'name', e.target.value)} className="input-base" />
                <input list="household-relation-options" placeholder="Relation (e.g. head, child)" value={m.relation}
                  onChange={(e) => updateMember(i, 'relation', e.target.value)} className="input-base" />
                <input type="number" min="0" placeholder="Age" value={m.age}
                  onChange={(e) => updateMember(i, 'age', e.target.value)} className="input-base" />
                <select value={m.sex} onChange={(e) => updateMember(i, 'sex', e.target.value)} className="input-base">
                  <option value="">Sex</option>
                  {SEX_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <button type="button" onClick={() => removeMember(i)} disabled={members.length === 1}
                  aria-label={`Remove member ${i + 1}`}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-admin hover:bg-warn-bg disabled:opacity-40">
                  Remove
                </button>
              </div>
            ))}
          </div>
          <datalist id="household-relation-options">
            {RELATIONS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </div>

        <div className="sticky bottom-32 z-20 flex justify-end rounded-xl border border-line-soft bg-white/95 px-3 py-2 shadow-lg backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
          <button type="submit" disabled={saving}
            className="w-full rounded-lg bg-beneficiary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-beneficiary-dark disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
            {saving ? 'Saving…' : existing ? 'Save household details' : 'Save household profile'}
          </button>
        </div>
      </form>
    </Card>
  )
}
