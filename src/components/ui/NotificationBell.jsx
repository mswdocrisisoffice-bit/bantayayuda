import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import {
  NOTIFICATION_LIMIT,
  fetchNotifications,
  formatNotificationTime,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../lib/notifications.js'

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  )
}

const TYPE_STYLES = {
  aid_assigned: { bg: '#E6F1FB', color: '#1d5fa8', label: 'Aid' },
  batch_assigned: { bg: '#FDF2E7', color: '#b7791f', label: 'Batch' },
  household_verified: { bg: '#E9F6EC', color: '#2f855a', label: 'Verified' },
  donation_distributed: { bg: '#E9F6EC', color: '#2f855a', label: 'Delivered' },
  donation_recorded: { bg: '#E9F6EC', color: '#2f855a', label: 'Received' },
  admin_message: { bg: '#E6F1FB', color: '#1d5fa8', label: 'MSWDO' },
  admin_reply: { bg: '#E9F6EC', color: '#2f855a', label: 'Reply' },
  new_comment: { bg: '#FDF2E7', color: '#b7791f', label: 'Comment' },
}

function TypeIcon({ type }) {
  if (type === 'household_verified') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
        <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    )
  }
  if (type === 'donation_distributed') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
        <path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" />
        <path d="M2 7h20v5H2z" />
        <path d="M12 22V7" />
        <path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" />
        <path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" />
      </svg>
    )
  }
  if (type === 'batch_assigned') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    )
  }
  if (type === 'admin_message' || type === 'admin_reply') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" />
      <path d="M2 7h20v5H2z" />
      <path d="M12 22V7" />
      <path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" />
      <path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" />
    </svg>
  )
}

/**
 * Bell + dropdown used by both portals. Notifications are read from the
 * `notifications` table and arrive live through Supabase Realtime.
 *
 * `variant="button"` (default) renders the round icon button used in the
 * dashboard banners. `variant="nav"` renders a phone bottom-navigation item
 * (icon + "Alerts" label) so the bell is reachable on small screens.
 *
 * The dropdown is drawn in a portal and flips above the trigger when there is
 * not enough room below, so it stays fully on screen on phones and inside the
 * fixed bottom navigation.
 */
export default function NotificationBell({
  userId,
  tone = 'dark',
  accent = '#1d5fa8',
  onNew,
  variant = 'button',
}) {
  const navigate = useNavigate()
  const isNav = variant === 'nav'
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pos, setPos] = useState(null)
  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  const onNewRef = useRef(onNew)
  // supabase.channel() reuses a channel with the same topic, and adding a
  // listener after it is subscribed throws. The bell can render more than once
  // (banner + phone bottom nav), so every instance needs its own channel.
  const channelId = useRef(`bell-${Math.random().toString(36).slice(2, 9)}`).current
  useEffect(() => { onNewRef.current = onNew })

  const unread = rows.filter((r) => !r.read_at).length

  async function load() {
    if (!userId) {
      setRows([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await fetchNotifications(userId)
      setRows(data)
      setError('')
    } catch {
      setRows([])
      setError('Notifications are not available yet. Please check again later.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  useEffect(() => {
    if (!userId) return undefined
    const channel = supabase
      .channel(`notifications-${userId}-${channelId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          const row = payload.new
          if (!row?.id) return
          setRows((prev) => {
            if (prev.some((r) => r.id === row.id)) return prev
            return [row, ...prev].slice(0, NOTIFICATION_LIMIT)
          })
          setError('')
          onNewRef.current?.(row)
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [userId])

  useEffect(() => {
    if (!open) return undefined
    function position() {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const margin = 12
      const gap = 8
      const width = Math.min(22 * 16, window.innerWidth - margin * 2)
      // Keep the panel on screen even when the trigger is not at the far right
      // (for example the "Alerts" item in the phone bottom navigation).
      const maxRight = Math.max(margin, window.innerWidth - width - margin)
      const right = Math.min(Math.max(margin, window.innerWidth - rect.right), maxRight)
      const spaceBelow = window.innerHeight - rect.bottom - margin - gap
      const spaceAbove = rect.top - margin - gap
      const openUp = spaceBelow < 260 && spaceAbove > spaceBelow
      const available = Math.max(160, openUp ? spaceAbove : spaceBelow)
      setPos({
        width,
        right,
        maxHeight: Math.min(window.innerHeight * 0.7, 512, available),
        ...(openUp
          ? { bottom: Math.max(margin, window.innerHeight - rect.top + gap) }
          : { top: rect.bottom + gap }),
      })
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    function onPointer(event) {
      if (panelRef.current?.contains(event.target)) return
      if (buttonRef.current?.contains(event.target)) return
      setOpen(false)
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function handleOpen() {
    setOpen((value) => !value)
    if (!open) await load()
  }

  async function handleRow(row) {
    setOpen(false)
    if (!row.read_at) {
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, read_at: new Date().toISOString() } : r)))
      try { await markNotificationRead(row.id) } catch { /* keep the UI responsive */ }
    }
    if (row.link) navigate(row.link)
  }

  async function handleMarkAll() {
    if (busy || !userId) return
    setBusy(true)
    const now = new Date().toISOString()
    setRows((prev) => prev.map((r) => (r.read_at ? r : { ...r, read_at: now })))
    try {
      await markAllNotificationsRead(userId)
    } catch {
      await load()
    } finally {
      setBusy(false)
    }
  }

  const buttonTone = tone === 'light'
    ? 'border-line bg-white text-ink hover:bg-line-soft'
    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Notifications"
      className="fixed z-[80] flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      style={{
        ...(pos?.top != null ? { top: pos.top } : {}),
        ...(pos?.bottom != null ? { bottom: pos.bottom } : {}),
        right: pos?.right ?? 16,
        width: pos?.width ?? 'min(22rem, calc(100vw - 1.5rem))',
        maxHeight: pos?.maxHeight ?? 'min(70vh, 32rem)',
      }}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft px-4 py-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-ink">Notifications</div>
          <div className="text-[10px] font-semibold text-faint">
            {unread > 0 ? `${unread} unread` : 'You are all caught up'}
          </div>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={handleMarkAll}
            disabled={busy}
            className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold transition hover:bg-line-soft disabled:opacity-50"
            style={{ color: accent }}
          >
            {busy ? 'Saving…' : 'Mark all read'}
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="space-y-2 p-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="flex gap-2">
                <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-line-soft" />
                <div className="flex-1 space-y-1.5 py-0.5">
                  <div className="h-2.5 w-3/4 animate-pulse rounded bg-line-soft" />
                  <div className="h-2 w-full animate-pulse rounded bg-line-soft" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-4 py-6 text-center">
            <p className="text-xs font-semibold text-ink">Notifications aren’t available yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">{error}</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-line-soft text-faint">
              <BellIcon />
            </span>
            <p className="mt-2 text-xs font-bold text-ink">No notifications yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">
              Updates about your aid and donations will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line-soft">
            {rows.map((row) => {
              const style = TYPE_STYLES[row.type] || TYPE_STYLES.aid_assigned
              const isUnread = !row.read_at
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => handleRow(row)}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-left transition hover:bg-line-soft/50 ${isUnread ? 'bg-white' : 'bg-line-soft/20'}`}
                >
                  <span
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    style={{ background: style.bg, color: style.color }}
                  >
                    <TypeIcon type={row.type} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className={`block text-xs leading-snug ${isUnread ? 'font-bold text-ink' : 'font-semibold text-muted'}`}>
                        {row.title}
                      </span>
                      {isUnread && <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} />}
                    </span>
                    {row.body && (
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-faint">{row.body}</span>
                    )}
                    <span className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold text-faint">
                      <span className="rounded-full px-1.5 py-0.5" style={{ background: style.bg, color: style.color }}>
                        {style.label}
                      </span>
                      {formatNotificationTime(row.created_at)}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )

  if (isNav) {
    return (
      <div className="relative flex flex-1">
        <button
          ref={buttonRef}
          type="button"
          onClick={handleOpen}
          aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
          aria-expanded={open}
          title="Notifications"
          className="flex w-full flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[10px] font-bold transition-colors"
          style={{ color: accent }}
        >
          <span
            className="relative flex h-9 w-9 items-center justify-center rounded-xl"
            style={{ background: `${accent}18` }}
          >
            <BellIcon />
            {unread > 0 && (
              <span
                className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[9px] font-extrabold leading-none text-white ring-2 ring-white"
                style={{ background: '#dc2626' }}
              >
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </span>
          <span className="truncate">Alerts</span>
        </button>
        {open && pos && createPortal(panel, document.body)}
      </div>
    )
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleOpen}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        title="Notifications"
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition ${buttonTone}`}
      >
        <BellIcon />
        {unread > 0 && (
          <span
            className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1 text-[10px] font-extrabold leading-none text-white ring-2 ring-white/60"
            style={{ background: '#dc2626' }}
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && pos && createPortal(panel, document.body)}
    </div>
  )
}
