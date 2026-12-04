import Card from '../../components/ui/Card.jsx'
import Badge from '../../components/ui/Badge.jsx'
import ClaimQr from '../../components/ClaimQr.jsx'
import { aidStatus } from '../../lib/aidStatus.js'

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const icons = {
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 19h2v2h-2z" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  pin: <><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></>,
  shield: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
}

/**
 * Beneficiaries no longer pick an item or file a claim. The MSWDO checks the
 * household in the registry, assigns the item + donation, and the QR appears
 * here automatically. This panel only reports that status and shows the QR.
 */
export default function BeneficiaryClaimForm({ household, aid = [], loading = false }) {
  if (!household) {
    return (
      <Card className="mt-4 p-5">
        <h2 className="text-sm font-bold text-ink">Complete your household details first</h2>
        <p className="mt-2 text-xs text-muted">
          Your household name and barangay are needed before the MSWDO can verify you and assign aid.
          Open “Settings → Profile” or finish the registration form above.
        </p>
      </Card>
    )
  }

  const verified = household.verification_status === 'verified'
  const assigned = aid.filter((r) => (r.status || 'confirmed') === 'confirmed' && !r.archived_at)
  const ready = assigned.filter((r) => !r.released_at)
  const released = assigned.filter((r) => r.released_at)

  return (
    <div className="mt-4 space-y-4">
      <Card className="overflow-hidden p-0">
        <div className="bg-gradient-to-br from-[#1e4a7a] to-[#0b2545] px-4 py-5 text-white sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10">
              <Icon path={icons.qr} className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#9cc3e8]">My aid &amp; QR</p>
              <h2 className="text-lg font-extrabold">Your assigned aid</h2>
              <p className="mt-1 text-xs text-white/70">
                The MSWDO checks your household and assigns the item for you. Once assigned, the QR
                appears here — show it at the distribution table so staff can release your aid.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 border-b border-line-soft p-4 text-xs sm:grid-cols-3 sm:p-5">
          <div className="flex items-start gap-2">
            <Icon path={icons.shield} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-beneficiary" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Household head</div>
              <div className="font-semibold text-ink">{household.household_head}</div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Icon path={icons.pin} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-beneficiary" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Barangay</div>
              <div className="font-semibold text-ink">{household.barangay}</div>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">Contact</div>
            <div className="font-semibold text-ink">{household.contact_number || household.phone || '—'}</div>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          <div className={`rounded-xl border-2 p-3 ${verified ? 'border-beneficiary-border bg-beneficiary-light/50' : 'border-warn-border bg-warn-bg/50'}`}>
            <div className="flex items-center gap-2">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${verified ? 'bg-beneficiary-light text-beneficiary-dark' : 'bg-warn-bg text-warn-text'}`}>
                <Icon path={icons.shield} className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-ink">
                  {verified ? 'Household verified by the MSWDO' : 'Waiting for MSWDO verification'}
                </p>
                <p className="text-[11px] text-muted">
                  {verified
                    ? 'Your household is confirmed for aid. Keep your contact details current so staff can reach you.'
                    : 'Nothing to choose here. Keep your household details filled in; once staff check and confirm your household, your assigned item and QR will appear below.'}
                </p>
              </div>
            </div>
          </div>

          {loading ? (
            <p className="mt-4 text-xs text-faint">Checking for assigned aid…</p>
          ) : ready.length === 0 ? (
            <div className="mt-4 rounded-xl border border-line-soft bg-line-soft/30 p-6 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-faint">
                <Icon path={icons.gift} className="h-5 w-5" />
              </span>
              <p className="mt-2 text-sm font-bold text-ink">No aid assigned yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-faint">
                {verified
                  ? 'You are verified. Wait for the MSWDO to assign your item — the QR will show up here as soon as it is recorded. You do not need to submit anything.'
                  : 'Once the MSWDO verifies your household and assigns an item, the QR appears here automatically.'}
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Ready to claim</p>
              {ready.map((r) => (
                <div key={r.id} className="rounded-xl border-2 border-beneficiary-border bg-beneficiary-light/40 p-4 text-center">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <span className="text-sm font-bold text-ink">{r.item}</span>
                    <span className="text-xs font-semibold text-muted">{r.quantity} {r.unit || ''}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-faint">
                    Assigned {fmtDate(r.created_at)} · Show this QR to the MSWDO to receive your aid
                  </p>
                  <div className="mt-4 flex justify-center">
                    <ClaimQr code={r.serial_number} size={156} />
                  </div>
                  <p className="mt-3 text-[11px] font-semibold text-beneficiary-dark">
                    Staff scan this QR to confirm and release your aid.
                  </p>
                </div>
              ))}
            </div>
          )}

          {released.length > 0 && (
            <div className="mt-5 border-t border-line-soft pt-4">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Already received</p>
              <div className="space-y-2">
                {released.map((r) => {
                  const status = aidStatus(r)
                  return (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-soft px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">{r.item}</span>
                        <span className="text-muted"> · {r.quantity} {r.unit || ''}</span>
                        <div className="font-mono text-[10px] text-faint">{r.serial_number}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Icon path={icons.clock} className="h-3.5 w-3.5 text-faint" />
                        <span className="text-[11px] text-faint">{fmtDate(r.released_at)}</span>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
