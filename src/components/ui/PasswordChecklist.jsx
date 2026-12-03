/* Shared strong-password checklist for every account-creation flow.
   Keep the rules in one place so the live checklist and the submit
   validation can never drift apart. */
export const PASSWORD_RULES = [
  { key: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { key: 'upper', label: 'An uppercase letter (A–Z)', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'A lowercase letter (a–z)', test: (p) => /[a-z]/.test(p) },
  { key: 'number', label: 'A number (0–9)', test: (p) => /\d/.test(p) },
]

export function isStrongPassword(password = '') {
  return PASSWORD_RULES.every((rule) => rule.test(password))
}

export default function PasswordChecklist({ password = '', accent = '#1d5fa8', className = '' }) {
  const met = PASSWORD_RULES.filter((rule) => rule.test(password)).length
  const complete = met === PASSWORD_RULES.length

  return (
    <div
      className={`rounded-lg border border-line-soft bg-white/80 px-3 py-2 ${className}`}
      aria-live="polite"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wide text-faint">
          Password requirements
        </span>
        <span
          className={`text-[10px] font-bold ${complete ? '' : 'text-faint'}`}
          style={complete ? { color: accent } : undefined}
        >
          {met}/{PASSWORD_RULES.length}
        </span>
      </div>
      <ul className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(password)
          return (
            <li
              key={rule.key}
              className={`flex items-center gap-1.5 text-[11px] font-semibold ${ok ? 'text-ink' : 'text-faint'}`}
            >
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none"
                style={
                  ok
                    ? { background: accent, color: '#fff' }
                    : { background: '#EDEBE4', color: '#888780' }
                }
                aria-hidden="true"
              >
                {ok ? '✓' : '•'}
              </span>
              {rule.label}
            </li>
          )
        })}
      </ul>
      <p
        className={`mt-1.5 text-[10px] font-bold ${complete ? '' : 'text-faint'}`}
        style={complete ? { color: accent } : undefined}
      >
        {complete
          ? '✓ All checks passed — you can continue'
          : `Complete all ${PASSWORD_RULES.length} checks to continue`}
      </p>
    </div>
  )
}
