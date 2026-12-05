import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { supabase } from '../../lib/supabase.js'
import { formatNotificationTime } from '../../lib/notifications.js'
import {
  commentSender,
  fetchAdminComments,
  fetchPeopleDirectory,
  fetchSentAdminMessages,
  replyToComment,
  sendAdminMessage,
} from '../../lib/adminInbox.js'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const icons = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4z" /><path d="M22 2 11 13" /></>,
  back: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
}

function senderId(flag) {
  return flag.beneficiary_id || flag.donor_id || null
}

function personFor(fallback, people) {
  const person = people[fallback.id]
  if (person) return person
  return {
    id: fallback.id,
    name: fallback.name,
    role: fallback.kind,
    barangay: fallback.barangay || '',
    email: fallback.email || '',
  }
}

export default function AdminMessages() {
  const location = useLocation()
  const focusId = new URLSearchParams(location.search).get('focus')

  const [comments, setComments] = useState([])
  const [people, setPeople] = useState({})
  const [sent, setSent] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const endRef = useRef(null)

  async function load(silent = false) {
    if (!silent) setLoading(true)
    try {
      const [commentRows, directory, sentRows] = await Promise.all([
        fetchAdminComments(),
        fetchPeopleDirectory(),
        fetchSentAdminMessages(),
      ])
      setComments(commentRows)
      setPeople(directory)
      setSent(sentRows)
      setLoadError('')
    } catch (err) {
      if (!silent) {
        setLoadError(err?.message || 'Could not load messages. Please try again.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live updates when a donor or household sends something new.
  useEffect(() => {
    let timer
    const channel = supabase
      .channel(`admin-chat-${Math.random().toString(36).slice(2, 9)}`)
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

  /* One conversation per donor / household. Incoming comments and admin
     replies are placed in the same thread in time order. */
  const conversations = useMemo(() => {
    const map = new Map()

    function ensure(person) {
      if (!person?.id) return null
      if (!map.has(person.id)) {
        map.set(person.id, {
          id: person.id,
          person,
          events: [],
          waiting: 0,
          lastAt: null,
          lastText: '',
        })
      }
      return map.get(person.id)
    }

    Object.values(people).forEach((person) => ensure(person))

    comments.forEach((flag) => {
      const sender = commentSender(flag, people)
      if (!sender.id) return
      const conversation = ensure(personFor(sender, people))
      if (!conversation) return

      if (flag.message) {
        conversation.events.push({
          key: `c-${flag.id}`,
          type: 'in',
          text: flag.message,
          at: flag.created_at,
        })
      }
      if (flag.admin_reply) {
        conversation.events.push({
          key: `r-${flag.id}`,
          type: 'out',
          text: flag.admin_reply,
          at: flag.replied_at || flag.created_at,
        })
      }
      if (!flag.admin_reply) conversation.waiting += 1
    })

    sent.forEach((row) => {
      const person = people[row.user_id]
      if (!person) return
      const conversation = ensure(person)
      conversation.events.push({
        key: `m-${row.id}`,
        type: 'out',
        text: row.body || row.title || '',
        at: row.created_at,
      })
    })

    const list = [...map.values()].map((conversation) => {
      conversation.events.sort(
        (a, b) => new Date(a.at || 0) - new Date(b.at || 0)
      )
      const last = conversation.events[conversation.events.length - 1]
      return {
        ...conversation,
        lastAt: last?.at || null,
        lastText: last?.text || '',
      }
    })

    return list.sort((a, b) => {
      const timeA = a.lastAt ? new Date(a.lastAt).getTime() : 0
      const timeB = b.lastAt ? new Date(b.lastAt).getTime() : 0
      if (timeB !== timeA) return timeB - timeA
      return a.person.name.localeCompare(b.person.name)
    })
  }, [comments, people, sent])

  const visibleConversations = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return conversations
    return conversations.filter((conversation) =>
      [conversation.person.name, conversation.person.barangay, conversation.lastText]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    )
  }, [conversations, search])

  const selected = conversations.find((conversation) => conversation.id === selectedId)

  // Deep link from the notification bell: open the person who wrote that comment.
  useEffect(() => {
    if (!focusId || loading) return
    const flag = comments.find((row) => row.id === focusId)
    const id = flag ? senderId(flag) : null
    if (id) setSelectedId(id)
  }, [focusId, loading, comments])

  // On a wide screen, open the newest conversation automatically. On a phone
  // the list stays visible until staff tap a person, like Messenger.
  useEffect(() => {
    if (loading || selectedId || focusId) return
    if (typeof window === 'undefined') return
    if (!window.matchMedia('(min-width: 1024px)').matches) return
    if (conversations[0]) setSelectedId(conversations[0].id)
  }, [loading, selectedId, focusId, conversations])

  // Keep the newest message in view.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [selectedId, selected?.events.length])

  function openConversation(id) {
    setSelectedId(id)
    setDraft('')
    setSendError('')
  }

  async function handleSend(event) {
    event?.preventDefault()
    const text = draft.trim()
    if (!text || !selected || sending) return

    setSending(true)
    setSendError('')
    setDraft('')

    const unreplied = comments
      .filter((flag) => senderId(flag) === selected.id && !flag.admin_reply)
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0]

    try {
      if (unreplied) {
        await replyToComment(unreplied.id, text)
        setComments((prev) =>
          prev.map((row) =>
            row.id === unreplied.id
              ? {
                  ...row,
                  admin_reply: text,
                  replied_at: new Date().toISOString(),
                }
              : row
          )
        )
      } else {
        await sendAdminMessage(selected.id, text)
        // Show it right away; the next refresh replaces the local copy.
        setSent((prev) => [
          {
            id: `local-${Date.now()}`,
            user_id: selected.id,
            title: 'Message from the MSWDO',
            body: text,
            created_at: new Date().toISOString(),
          },
          ...prev,
        ])
      }
    } catch (err) {
      setDraft(text)
      const message = err?.message || ''
      if (
        err?.code === '42883' ||
        /admin_send_message|function .* does not exist/i.test(message)
      ) {
        setSendError(
          'Sending is not set up in the database yet. Run 20261208_admin_inbox.sql in the Supabase SQL Editor.'
        )
      } else {
        setSendError(message || 'Could not send the message. Please try again.')
      }
    } finally {
      setSending(false)
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="space-y-3">
      <PageBanner
        title="Messages"
        description="Chat with donors and beneficiary households. Replies appear in their notification bell."
        icon={
          <Icon path={icons.chat} className="h-6 w-6" />
        }
        showBell={false}
      />

      {loadError && (
        <p className="rounded-lg border border-warn-text/30 bg-warn-bg px-3 py-2 text-[11px] font-semibold text-warn-text">
          {loadError}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-[330px_minmax(0,1fr)]">
        {/* Conversation list */}
        <Card
          className={`overflow-hidden p-0 ${
            selectedId ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="border-b border-line-soft p-3">
            <div className="relative">
              <Icon
                path={icons.search}
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search people…"
                className="w-full rounded-full border border-line bg-line-soft/50 py-2 pl-9 pr-3 text-xs outline-none focus:border-admin focus:bg-white"
              />
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto">
            {loading ? (
              <div className="space-y-1 p-2">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="flex items-center gap-2.5 rounded-xl p-2.5">
                    <div className="h-10 w-10 animate-pulse rounded-full bg-line-soft" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-2/3 animate-pulse rounded bg-line-soft" />
                      <div className="h-2.5 w-full animate-pulse rounded bg-line-soft" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleConversations.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-line-soft text-faint">
                  <Icon path={icons.chat} className="h-5 w-5" />
                </span>
                <p className="mt-2 text-xs font-bold text-ink">
                  {conversations.length === 0 ? 'No one to message yet' : 'No match found'}
                </p>
                <p className="mt-1 text-[11px] text-faint">
                  {conversations.length === 0
                    ? 'Donors and households will appear here.'
                    : 'Try a different name.'}
                </p>
              </div>
            ) : (
              <div className="p-1.5">
                {visibleConversations.map((conversation) => {
                  const active = conversation.id === selectedId
                  const isDonor = conversation.person.role === 'donor'
                  return (
                    <button
                      key={conversation.id}
                      type="button"
                      onClick={() => openConversation(conversation.id)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition ${
                        active ? 'bg-admin-light' : 'hover:bg-line-soft/70'
                      }`}
                    >
                      <Avatar name={conversation.person.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={`truncate text-xs font-bold ${
                              active ? 'text-admin-dark' : 'text-ink'
                            }`}
                          >
                            {conversation.person.name}
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-faint">
                            {conversation.lastAt
                              ? formatNotificationTime(conversation.lastAt)
                              : ''}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <span
                            className={`truncate text-[11px] ${
                              conversation.waiting > 0
                                ? 'font-semibold text-muted'
                                : 'text-faint'
                            }`}
                          >
                            {conversation.lastText || 'No messages yet'}
                          </span>
                          {conversation.waiting > 0 && (
                            <span className="flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded-full bg-[#dc2626] px-1 text-[9px] font-extrabold leading-none text-white">
                              {conversation.waiting > 9 ? '9+' : conversation.waiting}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] font-semibold text-faint">
                          {isDonor ? 'Donor' : 'Household'}
                          {conversation.person.barangay
                            ? ` · Brgy. ${conversation.person.barangay}`
                            : ''}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </Card>

        {/* Chat thread */}
        <Card
          className={`flex h-[70vh] flex-col overflow-hidden p-0 ${
            selectedId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-admin-light text-admin-dark">
                <Icon path={icons.chat} className="h-6 w-6" />
              </span>
              <p className="mt-3 text-sm font-bold text-ink">Select a conversation</p>
              <p className="mt-1 max-w-xs text-[11px] text-faint">
                Choose a donor or household on the left to see their comments and reply.
              </p>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center gap-2.5 border-b border-line-soft bg-white px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedId('')}
                  className="rounded-lg p-1.5 text-muted transition hover:bg-line-soft lg:hidden"
                  aria-label="Back to conversations"
                >
                  <Icon path={icons.back} />
                </button>
                <Avatar name={selected.person.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-ink">
                    {selected.person.name}
                  </div>
                  <div className="truncate text-[10px] font-semibold text-faint">
                    {selected.person.role === 'donor' ? 'Donor' : 'Beneficiary household'}
                    {selected.person.barangay
                      ? ` · Brgy. ${selected.person.barangay}`
                      : ''}
                  </div>
                </div>
                {selected.waiting > 0 && (
                  <span className="shrink-0 rounded-full bg-warn-bg px-2 py-0.5 text-[10px] font-bold text-warn-text">
                    {selected.waiting} waiting
                  </span>
                )}
              </div>

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-cream/50 p-3">
                {selected.events.length === 0 ? (
                  <div className="flex h-full items-center justify-center px-6 text-center">
                    <p className="text-[11px] text-faint">
                      No messages yet. Say hello to {selected.person.name}.
                    </p>
                  </div>
                ) : (
                  selected.events.map((event) => (
                    <div
                      key={event.key}
                      className={`flex ${event.type === 'out' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-sm sm:max-w-[75%] ${
                          event.type === 'out'
                            ? 'rounded-br-sm bg-admin text-white'
                            : 'rounded-bl-sm border border-line bg-white text-ink'
                        }`}
                      >
                        <div>{event.text}</div>
                        <div
                          className={`mt-1 text-[9px] font-semibold ${
                            event.type === 'out' ? 'text-white/65' : 'text-faint'
                          }`}
                        >
                          {formatNotificationTime(event.at)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={handleSend} className="shrink-0 border-t border-line-soft bg-white p-2.5">
                {sendError && (
                  <p className="mb-2 rounded-lg bg-warn-bg px-2.5 py-1.5 text-[10px] font-semibold text-warn-text">
                    {sendError}
                  </p>
                )}
                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={onKeyDown}
                    rows={1}
                    placeholder={`Message ${selected.person.name}…`}
                    className="max-h-28 min-h-[38px] flex-1 resize-none rounded-2xl border border-line bg-line-soft/40 px-3 py-2 text-xs outline-none focus:border-admin focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-admin text-white transition hover:bg-admin-dark disabled:opacity-40"
                    aria-label="Send message"
                  >
                    <Icon path={icons.send} className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 px-1 text-[9px] text-faint">
                  Enter to send · Shift + Enter for a new line
                </p>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
