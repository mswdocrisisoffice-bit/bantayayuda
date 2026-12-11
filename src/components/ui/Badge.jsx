const tones = {
  confirmed: 'bg-donor-light text-donor-dark ring-donor-border',
  pending: 'bg-warn-bg text-warn-text ring-warn-border',
  rejected: 'bg-admin-light text-admin-dark ring-admin-border',
  transit: 'bg-beneficiary-light text-beneficiary-dark ring-beneficiary-border',
  government: 'bg-beneficiary-light text-beneficiary-dark ring-beneficiary-border',
  nonGovernment: 'bg-donor-light text-donor-dark ring-donor-border',
  neutral: 'bg-line-soft text-muted ring-line',
}

export default function Badge({ children, tone = 'neutral' }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${tones[tone] || tones.neutral}`}
    >
      {children}
    </span>
  )
}
