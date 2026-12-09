import { useEffect, useMemo, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import { supabase } from '../../lib/supabase.js'

const MIGRATION = 'supabase/migrations/20261215_beneficiary_privacy_consent.sql'

const KIND_LABELS = {
  access: 'Access',
  correction: 'Correction',
  erasure: 'Erasure',
  objection: 'Objection',
  portability: 'Portability',
}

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

/**
 * Admin-only overview for RA 10173: which beneficiary accounts recorded consent
 * and the data-subject requests (correction, erasure, …) waiting for staff.
 */
export default function PrivacyRequestsCard() {
  const [profiles, setProfiles] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [view, setView] = useState('open') // 'open' | 'all' | 'consent'

  async function load() {
    setLoading(true)
    const [profilesRes, requestsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, privacy_consent_at, privacy_consent_version')
        .eq('role', 'beneficiary'),
      supabase
        .from('privacy_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
    ])
    setLoading(false)

    const missing =
      [profilesRes.error, requestsRes.error].find(
        (e) => e && (e.code === '42703' || e.code === '42P01' || /column|relation/i.test(e.message || ''))
      )
    if (missing) {
      setError(`Privacy data is not set up yet. Run ${MIGRATION} in the Supabase SQL Editor.`)
      return
    }

    setError('')
    setProfiles(profilesRes.data || [])
    setRequests(requestsRes.data || [])
  }

  useEffect(() => { load() }, [])

  const noConsent = useMemo(
    () => profiles.filter((p) => !p.privacy_consent_at),
    [profiles]
  )
  const openRequests = useMemo(
    () => requests.filter((r) => r.status === 'open' || r.status === 'in_review'),
    [requests]
  )

  async function setStatus(request, status) {
    const note =
      status === 'rejected'
        ? window.prompt('Reason for rejecting (the beneficiary will see this):', '') ?? ''
        : window.prompt('Note to the beneficiary (optional):', '') ?? ''
    setBusyId(request.id)
    const { data, error: updateError } = await supabase
      .from('privacy_requests')
      .update({
        status,
        admin_note: note.trim() || null,
        resolved_at: status === 'resolved' || status === 'rejected' ? new Date().toISOString() : null,
      })
      .eq('id', request.id)
      .select('id')
    setBusyId(null)
    if (updateError || !data || data.length === 0) {
      setError(updateError?.message || 'Nothing changed. Check that your account still has admin access.')
      return
    }
    load()
  }

  const shown = view === 'open'
    ? openRequests
    : view === 'all'
      ? requests
      : []

  return (
    <Card className="mb-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-beneficiary-light text-beneficiary-dark">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            Data privacy (RA 10173)
          </h2>
          <p className="mt-1 text-[11px] text-faint">
            Consent recorded at sign-up and data-subject requests from beneficiaries.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'open', label: `Open requests · ${openRequests.length}` },
            { key: 'all', label: `All requests · ${requests.length}` },
            { key: 'consent', label: `No consent · ${noConsent.length}` },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setView(opt.key)}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                view === opt.key
                  ? 'border-admin bg-admin text-white'
                  : 'border-line-soft bg-white text-muted hover:border-admin hover:text-admin-dark'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="mt-3 rounded-lg bg-warn-bg px-3 py-2 text-[11px] font-semibold text-warn-text">{error}</p>}
      {loading && <p className="mt-3 text-xs text-faint">Loading privacy records…</p>}

      {!loading && view === 'consent' && (
        noConsent.length === 0 ? (
          <p className="mt-3 text-xs text-faint">Every beneficiary account has consent on record.</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {noConsent.map((p) => (
              <span key={p.id} className="rounded-lg border border-line-soft bg-white px-2.5 py-1.5 text-[11px] text-muted">
                <b className="text-ink">{p.full_name || p.email || 'Unnamed'}</b>
                {p.email ? ` · ${p.email}` : ''} · <span className="font-semibold text-warn-text">no consent</span>
              </span>
            ))}
          </div>
        )
      )}

      {!loading && view !== 'consent' && (
        shown.length === 0 ? (
          <p className="mt-3 text-xs text-faint">
            {view === 'open' ? 'No privacy requests waiting.' : 'No privacy requests yet.'}
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {shown.map((r) => {
              const style = STATUS_STYLES[r.status] || STATUS_STYLES.open
              return (
                <div key={r.id} className="rounded-lg border border-line-soft bg-white px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      {KIND_LABELS[r.kind] || r.kind} · {r.role}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{ background: style.bg, color: style.color }}
                    >
                      {String(r.status).replace('_', ' ')}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-faint">
                    {fmt(r.created_at)}
                    {r.resolved_at ? ` · closed ${fmt(r.resolved_at)}` : ''}
                  </div>
                  {r.message && <p className="mt-1 text-[11px] text-muted">“{r.message}”</p>}
                  {r.admin_note && (
                    <p className="mt-1 rounded bg-beneficiary-light px-2 py-1 text-[11px] text-beneficiary-dark">
                      Reply: {r.admin_note}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => setStatus(r, 'in_review')}
                        disabled={busyId === r.id}
                        className="rounded-lg border border-line-soft px-2.5 py-1 text-[10px] font-bold text-muted hover:border-admin hover:text-admin-dark disabled:opacity-50"
                      >
                        Start review
                      </button>
                    )}
                    {(r.status === 'open' || r.status === 'in_review') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setStatus(r, 'resolved')}
                          disabled={busyId === r.id}
                          className="rounded-lg bg-beneficiary px-2.5 py-1 text-[10px] font-bold text-white hover:bg-beneficiary-dark disabled:opacity-50"
                        >
                          {busyId === r.id ? 'Saving…' : 'Resolve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setStatus(r, 'rejected')}
                          disabled={busyId === r.id}
                          className="rounded-lg border border-line-soft px-2.5 py-1 text-[10px] font-bold text-muted hover:border-admin hover:text-admin-dark disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                  {r.kind === 'erasure' && (r.status === 'open' || r.status === 'in_review') && (
                    <p className="mt-1 text-[10px] text-warn-text">
                      After resolving, archive or delete the household from the registry / Archive tab.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )
      )}
    </Card>
  )
}
