import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import { supabase } from '../../lib/supabase.js'
import { PRIVACY_VERSION, consentIsCurrent } from '../../lib/privacy.js'

const MIGRATION = 'supabase/migrations/20261215_beneficiary_privacy_consent.sql'

const REQUEST_KINDS = [
  { value: 'erasure', label: 'Erase or block my data' },
  { value: 'correction', label: 'Correct my data' },
  { value: 'access', label: 'Give me access to my data' },
  { value: 'objection', label: 'Object to how my data is used' },
  { value: 'portability', label: 'Give me a copy (portability)' },
]

const STATUS_STYLES = {
  open: { bg: 'var(--tone-amber-soft, #fef3c7)', color: 'var(--warn-text, #92400e)' },
  in_review: { bg: '#E6F1FB', color: '#1d5fa8' },
  resolved: { bg: '#E9F6EC', color: '#2f855a' },
  rejected: { bg: '#f1f1f1', color: '#666' },
}

function fmt(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/**
 * Data Privacy Act (RA 10173) tools for a beneficiary: consent status, a copy of
 * their data, and data-subject requests (correction, erasure, …).
 */
export default function PrivacySettings({ userId, email, household, aid = [], flags = [] }) {
  const [consent, setConsent] = useState({ at: null, version: null })
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState('erasure')
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function load() {
    if (!userId) return
    setLoading(true)
    const [consentRes, requestsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('privacy_consent_at, privacy_consent_version')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('privacy_requests')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
    ])
    setLoading(false)

    const missing =
      [consentRes.error, requestsRes.error].find(
        (e) => e && (e.code === '42703' || e.code === '42P01' || /column|relation/i.test(e.message || ''))
      )
    if (missing) {
      setError(`The privacy tools are not set up in the database yet. Ask the MSWDO to run ${MIGRATION}.`)
      return
    }

    setError('')
    setConsent({
      at: consentRes.data?.privacy_consent_at || null,
      version: consentRes.data?.privacy_consent_version || null,
    })
    setRequests(requestsRes.data || [])
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  async function acceptNotice() {
    setBusy(true)
    setError('')
    const { error: rpcError } = await supabase.rpc('record_my_consent', { p_version: PRIVACY_VERSION })
    setBusy(false)
    if (rpcError) {
      setError(rpcError.message || 'Could not save your consent.')
      return
    }
    setNotice('Thank you. Your consent is now on record.')
    load()
  }

  function downloadMyData() {
    downloadJson(`bantayayuda-my-data-${new Date().toISOString().slice(0, 10)}.json`, {
      exported_at: new Date().toISOString(),
      account: { id: userId, email },
      privacy: {
        consent_at: consent.at,
        consent_version: consent.version,
        notice_version: PRIVACY_VERSION,
        requests,
      },
      household,
      aid_received: aid,
      messages: flags,
    })
  }

  async function submitRequest(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const { error: insertError } = await supabase.from('privacy_requests').insert({
      user_id: userId,
      role: 'beneficiary',
      kind,
      message: message.trim() || null,
    })
    setBusy(false)
    if (insertError) {
      setError(insertError.message || 'Could not send your request.')
      return
    }
    setMessage('')
    setNotice('Your request was sent to the MSWDO. Check this page for the reply.')
    load()
  }

  const hasConsent = Boolean(consent.at)
  const current = consentIsCurrent(consent.at, consent.version)

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-ink">Your data &amp; privacy</h2>
            <p className="mt-1 text-xs text-faint">
              Under RA 10173 you have the right to know what we hold and to ask us to correct or delete it.
            </p>
          </div>
          <Link
            to="/privacy"
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-bold text-ink transition hover:border-beneficiary hover:bg-beneficiary-light"
          >
            Read the Privacy Notice →
          </Link>
        </div>

        <div className="mt-4 rounded-xl border border-line-soft bg-white p-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-faint">Consent</div>
          {loading ? (
            <p className="mt-1 text-xs text-faint">Checking…</p>
          ) : hasConsent ? (
            <p className="mt-1 text-xs text-muted">
              <span className={current ? 'font-bold text-beneficiary-dark' : 'font-bold text-warn-text'}>
                {current ? '✓ Accepted' : '⚠ Older version accepted'}
              </span>{' '}
              · version {consent.version || 'unknown'} · {fmt(consent.at)}
            </p>
          ) : (
            <p className="mt-1 text-xs text-warn-text">
              No consent on record yet. Please read the notice and accept it below.
            </p>
          )}

          {!loading && !current && (
            <button
              type="button"
              onClick={acceptNotice}
              disabled={busy}
              className="mt-2 rounded-lg bg-beneficiary px-4 py-2 text-xs font-bold text-white hover:bg-beneficiary-dark disabled:opacity-60"
            >
              {busy ? 'Saving…' : `I accept the Privacy Notice (v${PRIVACY_VERSION})`}
            </button>
          )}
        </div>
      </Card>

      <Card className="p-4 sm:p-6">
        <h2 className="text-sm font-bold text-ink">Get a copy of my data</h2>
        <p className="mt-1 text-xs text-faint">
          Downloads a JSON file with your household details, your aid records, your messages, and your privacy requests.
        </p>
        <button
          type="button"
          onClick={downloadMyData}
          className="mt-3 rounded-lg border border-beneficiary bg-white px-4 py-2 text-xs font-bold text-beneficiary-dark hover:bg-beneficiary-light"
        >
          ⬇ Download my data
        </button>
      </Card>

      <Card className="p-4 sm:p-6">
        <h2 className="text-sm font-bold text-ink">Send a privacy request</h2>
        <p className="mt-1 text-xs text-faint">
          Ask the MSWDO to correct or delete your data. Staff will review it and reply here.
        </p>
        <form onSubmit={submitRequest} className="mt-3 space-y-3">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-beneficiary sm:max-w-sm"
          >
            {REQUEST_KINDS.map((k) => (
              <option key={k.value} value={k.value}>{k.label}</option>
            ))}
          </select>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Tell us what to correct or delete (optional)."
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-beneficiary"
          />
          <button
            type="submit"
            disabled={busy || !userId}
            className="rounded-lg bg-beneficiary px-4 py-2 text-xs font-bold text-white hover:bg-beneficiary-dark disabled:opacity-60"
          >
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </form>

        {notice && <p className="mt-3 text-xs font-semibold text-beneficiary-dark">{notice}</p>}
        {error && <p className="mt-3 text-xs font-semibold text-admin">{error}</p>}
      </Card>

      <Card className="p-4 sm:p-6">
        <h2 className="text-sm font-bold text-ink">My privacy requests</h2>
        {requests.length === 0 ? (
          <p className="mt-2 text-xs text-faint">No requests yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {requests.map((r) => {
              const style = STATUS_STYLES[r.status] || STATUS_STYLES.open
              return (
                <div key={r.id} className="rounded-lg border border-line-soft bg-white px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold capitalize text-ink">
                      {REQUEST_KINDS.find((k) => k.value === r.kind)?.label || r.kind}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{ background: style.bg, color: style.color }}
                    >
                      {String(r.status).replace('_', ' ')}
                    </span>
                  </div>
                  {r.message && <p className="mt-1 text-[11px] text-muted">{r.message}</p>}
                  {r.admin_note && (
                    <p className="mt-1 rounded bg-beneficiary-light px-2 py-1 text-[11px] text-beneficiary-dark">
                      MSWDO: {r.admin_note}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] text-faint">Sent {fmt(r.created_at)}</p>
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
