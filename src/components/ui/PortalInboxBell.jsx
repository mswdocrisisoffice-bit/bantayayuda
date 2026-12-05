import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase.js'
import { formatNotificationTime } from '../../lib/notifications.js'

function ChatIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

function SendIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </svg>
  )
}

function seenKey(userId) {
  return `bantayayuda:mswdo-seen:${userId}`
}

function readSeen(userId) {
  try {
    return localStorage.getItem(seenKey(userId)) || ''
  } catch {
    return ''
  }
}

function writeSeen(userId, iso) {
  try {
    localStorage.setItem(seenKey(userId), iso)
  } catch {
    /* private mode / storage full — the badge simply comes back next visit */
  }
}

/**
 * Messages bell for a donor or household. It opens a small Messenger-style
 * chat with the MSWDO: the person's notes appear on the right and the staff
 * replies on the left. New notes are written to `donation_flags`, so they show
 * up in the admin Messages page right away.
 */
export default function PortalInboxBell({
  userId,
  role = 'beneficiary',
  tone = 'dark',
  accent = 'var(--beneficiary)',
}) {
  const ownerField = role === 'donor' ? 'donor_id' : 'beneficiary_id'
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState([])
  const [adminMessages, setAdminMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [seenAt, setSeenAt] = useState(() => readSeen(userId))
  const [pos, setPos] = useState(null)
  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  const threadRef = useRef(null)
  const channelId = useRef(`portal-inbox-${Math.random().toString(36).slice(2, 9)}`).current

  async function load() {
    if (!userId) {
      setRows([])
      setAdminMessages([])
      setLoading(false)
      return
    }
    try {
      const { data, error: flagsError } = await supabase
        .from('donation_flags')
        .select('*')
        .eq(ownerField, userId)
        .neq('status', 'archived')
        .order('created_at', { ascending: true })
      if (flagsError) throw flagsError
      setRows(data || [])

      // Staff can also start a brand-new message from the admin inbox. Those
      // arrive as notifications, so merge them into the same conversation.
      const { data: notes, error: notesError } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .eq('type', 'admin_message')
        .order('created_at', { ascending: true })
        .limit(100)
      setAdminMessages(notesError ? [] : notes || [])
      setError('')
    } catch {
      setRows([])
      setAdminMessages([])
      setError('Messages are not available yet. Please check again later.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, ownerField])

  // Keep the open conversation live. Nothing is subscribed while the panel is
  // closed, so the two header bells (phone + desktop) stay lightweight.
  useEffect(() => {
    if (!userId || !open) return undefined
    let timer
    function refresh() {
      clearTimeout(timer)
      timer = setTimeout(load, 300)
    }

    const flags = supabase
      .channel(`portal-inbox-${channelId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'donation_flags', filter: `${ownerField}=eq.${userId}` },
        refresh
      )
      .subscribe()

    const notes = supabase
      .channel(`portal-inbox-notes-${channelId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        refresh
      )
      .subscribe()

    return () => {
      clearTimeout(timer)
      supabase.removeChannel(flags)
      supabase.removeChannel(notes)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, ownerField, open])

  useEffect(() => {
    setSeenAt(userId ? readSeen(userId) : '')
  }, [userId])

  useEffect(() => {
    if (!open) return undefined

    function position() {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const margin = 12
      const gap = 8
      const width = Math.min(22 * 16, window.innerWidth - margin * 2)
      const maxRight = Math.max(margin, window.innerWidth - width - margin)
      const right = Math.min(Math.max(margin, window.innerWidth - rect.right), maxRight)
      const spaceBelow = window.innerHeight - rect.bottom - margin - gap
      const spaceAbove = rect.top - margin - gap
      const openUp = spaceBelow < 320 && spaceAbove > spaceBelow
      const available = Math.max(200, openUp ? spaceAbove : spaceBelow)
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

  // Jump to the newest message whenever the panel opens or a message arrives.
  useEffect(() => {
    if (!open) return
    const box = threadRef.current
    if (box) box.scrollTop = box.scrollHeight
  }, [open, rows, adminMessages])

  const thread = useMemo(() => {
    const items = []
    for (const flag of rows) {
      if (flag.message) {
        items.push({
          id: `${flag.id}-note`,
          from: 'me',
          text: flag.message,
          at: flag.created_at,
        })
      }
      if (flag.admin_reply) {
        items.push({
          id: `${flag.id}-reply`,
          from: 'mswdo',
          text: flag.admin_reply,
          at: flag.replied_at || flag.created_at,
        })
      }
    }
    for (const note of adminMessages) {
      items.push({
        id: `note-${note.id}`,
        from: 'mswdo',
        text: note.body || note.title || 'Message from the MSWDO',
        at: note.created_at,
      })
    }
    return items.sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0))
  }, [rows, adminMessages])

  const unseen = thread.filter(
    (item) => item.from === 'mswdo' && (!seenAt || new Date(item.at || 0) > new Date(seenAt))
  ).length
  const badge = unseen > 9 ? '9+' : String(unseen)

  function handleOpen() {
    const next = !open
    setOpen(next)
    if (next) {
      load()
      const now = new Date().toISOString()
      writeSeen(userId, now)
      setSeenAt(now)
    }
  }

  async function handleSend(event) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || !userId || sending) return
    setSending(true)
    setSendError('')
    const { error: insertError } = await supabase.from('donation_flags').insert({
      kind: role,
      [ownerField]: userId,
      message: text,
    })
    setSending(false)
    if (insertError) {
      setSendError(insertError.message || 'Could not send your message. Try again.')
      return
    }
    setDraft('')
    await load()
    const box = threadRef.current
    if (box) box.scrollTop = box.scrollHeight
  }

  const buttonTone =
    tone === 'light'
      ? 'border-line bg-white text-ink hover:bg-line-soft'
      : 'border-white/25 bg-white/10 text-white hover:bg-white/20'

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Messages with the MSWDO"
      className="fixed z-[80] flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      style={{
        ...(pos?.top != null ? { top: pos.top } : {}),
        ...(pos?.bottom != null ? { bottom: pos.bottom } : {}),
        right: pos?.right ?? 16,
        width: pos?.width ?? 'min(22rem, calc(100vw - 1.5rem))',
        maxHeight: pos?.maxHeight ?? 'min(72vh, 35rem)',
      }}
    >
      <div className="flex shrink-0 items-center gap-2.5 border-b border-line-soft px-4 py-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          style={{ background: `color-mix(in srgb, ${accent} 14%, transparent)`, color: accent }}
        >
          <ChatIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-bold text-ink">MSWDO</div>
          <div className="text-[10px] font-semibold text-faint">
            Manolo Fortich · messages and replies
          </div>
        </div>
      </div>

      <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto bg-line-soft/30 px-3 py-3">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className={`flex ${n % 2 ? 'justify-start' : 'justify-end'}`}>
                <div className="h-9 w-2/3 animate-pulse rounded-2xl bg-line-soft" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-2 py-8 text-center">
            <p className="text-xs font-semibold text-ink">Messages aren’t available yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">{error}</p>
          </div>
        ) : thread.length === 0 ? (
          <div className="px-2 py-8 text-center">
            <span
              className="mx-auto flex h-11 w-11 items-center justify-center rounded-full"
              style={{ background: `color-mix(in srgb, ${accent} 14%, transparent)`, color: accent }}
            >
              <ChatIcon />
            </span>
            <p className="mt-2 text-xs font-bold text-ink">No messages yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">
              Send a note to the MSWDO and their reply will show up here.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {thread.map((item) => {
              const mine = item.from === 'me'
              return (
                <div key={item.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] ${mine ? 'text-right' : 'text-left'}`}>
                    <div
                      className={`inline-block whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        mine
                          ? 'rounded-br-sm text-white'
                          : 'rounded-bl-sm border border-line-soft bg-white text-ink'
                      }`}
                      style={mine ? { background: accent } : undefined}
                    >
                      {item.text}
                    </div>
                    <div className="mt-0.5 text-[10px] font-semibold text-faint">
                      {mine ? 'You' : 'MSWDO'} · {formatNotificationTime(item.at)}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <form onSubmit={handleSend} className="shrink-0 border-t border-line-soft bg-white px-3 py-2.5">
        {sendError && (
          <p className="mb-1.5 rounded-lg bg-warn-bg px-2 py-1 text-[10px] font-semibold text-warn-text">
            {sendError}
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                handleSend(event)
              }
            }}
            rows={1}
            maxLength={500}
            placeholder="Message the MSWDO…"
            className="max-h-24 min-h-[2.5rem] flex-1 resize-none rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink outline-none transition focus:border-line"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending || !userId}
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition disabled:opacity-40"
            style={{ background: accent }}
          >
            <SendIcon />
          </button>
        </div>
        <p className="mt-1 text-[10px] text-faint">Enter to send · Shift+Enter for a new line</p>
      </form>
    </div>
  )

  return (
    <div className="no-print relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleOpen}
        aria-label={`Messages with the MSWDO${unseen ? `, ${unseen} new` : ''}`}
        aria-expanded={open}
        title="Messages with the MSWDO"
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition ${buttonTone}`}
      >
        <ChatIcon />
        {unseen > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#dc2626] px-1 text-[10px] font-extrabold leading-none text-white ring-2 ring-white/60">
            {badge}
          </span>
        )}
      </button>

      {open && pos && createPortal(panel, document.body)}
    </div>
  )
}
