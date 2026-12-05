import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { formatNotificationTime } from '../../lib/notifications.js'
import {
  commentSender,
  fetchAdminComments,
  fetchPeopleDirectory,
} from '../../lib/adminInbox.js'

function BellIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  )
}

function ChatIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

const PREVIEW = 120

/**
 * Admin inbox bell, shown in the page header. It reads donor and beneficiary
 * comments directly from `donation_flags` (admins can read every row) and shows
 * how many are waiting for a reply. Tapping a row opens the Messages page.
 */
export default function AdminInboxBell({ tone = 'light' }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState([])
  const [people, setPeople] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [pos, setPos] = useState(null)
  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  const channelId = useRef(`admin-inbox-${Math.random().toString(36).slice(2, 9)}`).current

  const waiting = rows.filter((row) => !row.admin_reply).length
  const unreadLabel = waiting > 9 ? '9+' : String(waiting)

  async function load(silent = false) {
    if (!silent) setLoading(true)
    try {
      const [comments, directory] = await Promise.all([
        fetchAdminComments(),
        fetchPeopleDirectory(),
      ])
      setRows(comments)
      setPeople(directory)
      setError('')
    } catch {
      if (!silent) {
        setRows([])
        setError('Comments are not available yet. Please check again later.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // New comments and replies arrive live.
  useEffect(() => {
    let timer
    const channel = supabase
      .channel(`admin-inbox-${channelId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'donation_flags' },
        () => {
          clearTimeout(timer)
          timer = setTimeout(() => load(true), 350)
        }
      )
      .subscribe()

    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!open) return undefined

    function position() {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const margin = 12
      const gap = 8
      const width = Math.min(24 * 16, window.innerWidth - margin * 2)
      const maxRight = Math.max(margin, window.innerWidth - width - margin)
      const right = Math.min(Math.max(margin, window.innerWidth - rect.right), maxRight)
      const spaceBelow = window.innerHeight - rect.bottom - margin - gap
      const spaceAbove = rect.top - margin - gap
      const openUp = spaceBelow < 300 && spaceAbove > spaceBelow
      const available = Math.max(180, openUp ? spaceAbove : spaceBelow)
      setPos({
        width,
        right,
        maxHeight: Math.min(window.innerHeight * 0.72, 560, available),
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

  function goToMessages(flagId) {
    setOpen(false)
    navigate(flagId ? `/admin/messages?focus=${flagId}` : '/admin/messages')
  }

  const recent = rows.slice(0, 8)

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Comments from donors and households"
      className="fixed z-[80] flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      style={{
        ...(pos?.top != null ? { top: pos.top } : {}),
        ...(pos?.bottom != null ? { bottom: pos.bottom } : {}),
        right: pos?.right ?? 16,
        width: pos?.width ?? 'min(24rem, calc(100vw - 1.5rem))',
        maxHeight: pos?.maxHeight ?? 'min(72vh, 35rem)',
      }}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft px-4 py-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-ink">Messages &amp; comments</div>
          <div className="text-[10px] font-semibold text-faint">
            {waiting > 0
              ? `${waiting} waiting for a reply`
              : rows.length > 0
                ? 'All comments have a reply'
                : 'Donor and household messages appear here'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => load()}
          className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold text-admin-dark transition hover:bg-admin-light"
        >
          Refresh
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="flex gap-2">
                <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-line-soft" />
                <div className="flex-1 space-y-1.5 py-0.5">
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-line-soft" />
                  <div className="h-2 w-full animate-pulse rounded bg-line-soft" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-4 py-6 text-center">
            <p className="text-xs font-semibold text-ink">Comments aren’t available yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">{error}</p>
          </div>
        ) : recent.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-admin-light text-admin-dark">
              <ChatIcon />
            </span>
            <p className="mt-2 text-xs font-bold text-ink">No comments yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">
              When a donor or household sends a message, it will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line-soft">
            {recent.map((row) => {
              const sender = commentSender(row, people)
              const needsReply = !row.admin_reply
              const text = String(row.message || '').trim()
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => goToMessages(row.id)}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-left transition hover:bg-line-soft/50 ${
                    needsReply ? 'bg-white' : 'bg-line-soft/20'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      sender.kind === 'donor'
                        ? 'bg-donor-light text-donor-dark'
                        : 'bg-beneficiary-light text-beneficiary-dark'
                    }`}
                  >
                    <ChatIcon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="block truncate text-xs font-bold text-ink">
                        {sender.name}
                      </span>
                      {needsReply && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#dc2626]" />
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                      {text.length > PREVIEW ? `${text.slice(0, PREVIEW)}…` : text}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-faint">
                      <span
                        className={`rounded-full px-1.5 py-0.5 ${
                          sender.kind === 'donor'
                            ? 'bg-donor-light text-donor-dark'
                            : 'bg-beneficiary-light text-beneficiary-dark'
                        }`}
                      >
                        {sender.kind === 'donor' ? 'Donor' : 'Household'}
                      </span>
                      <span className={needsReply ? 'text-warn-text' : 'text-donor-dark'}>
                        {needsReply ? 'Needs reply' : 'Replied'}
                      </span>
                      <span>· {formatNotificationTime(row.created_at)}</span>
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => goToMessages()}
        className="shrink-0 border-t border-line-soft bg-line-soft/40 px-4 py-3 text-xs font-bold text-admin-dark transition hover:bg-admin-light"
      >
        Open all messages →
      </button>
    </div>
  )

  const buttonTone =
    tone === 'dark'
      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
      : 'border-line bg-white text-ink shadow-sm hover:bg-line-soft'

  return (
    <div className="no-print relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleOpen}
        aria-label={`Notifications${waiting ? `, ${waiting} waiting for a reply` : ''}`}
        aria-expanded={open}
        title="Messages and comments from donors and households"
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${buttonTone}`}
      >
        <BellIcon />
        {waiting > 0 && (
          <span
            className={`absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#dc2626] px-1 text-[10px] font-extrabold leading-none text-white ring-2 ${
              tone === 'dark' ? 'ring-white/60' : 'ring-white'
            }`}
          >
            {unreadLabel}
          </span>
        )}
      </button>

      {open && pos && createPortal(panel, document.body)}
    </div>
  )
}
