/** Human-friendly account activity from Supabase auth's last_sign_in_at. */
export function accountActivity(lastSignInAt, signedUpAt) {
  const source = lastSignInAt || signedUpAt
  if (!source) {
    return { label: 'No login yet', short: 'Unknown', tone: 'neutral', days: null, at: null }
  }

  const time = new Date(source).getTime()
  if (Number.isNaN(time)) {
    return { label: 'No login yet', short: 'Unknown', tone: 'neutral', days: null, at: null }
  }

  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000))
  const days = Math.floor(minutes / 1440)

  if (minutes < 15) return { label: 'Active now', short: 'Active', tone: 'online', days, at: source }
  if (days < 1) return { label: `Active ${minutes} min ago`, short: 'Today', tone: 'online', days, at: source }
  if (days === 1) return { label: 'Active yesterday', short: '1 day', tone: 'recent', days, at: source }
  if (days < 7) return { label: `${days} days inactive`, short: `${days}d`, tone: 'recent', days, at: source }
  if (days < 30) {
    const weeks = Math.floor(days / 7)
    return { label: `${weeks} week${weeks === 1 ? '' : 's'} inactive`, short: `${weeks}w`, tone: 'warning', days, at: source }
  }
  if (days < 365) {
    const months = Math.floor(days / 30)
    return { label: `${months} month${months === 1 ? '' : 's'} inactive`, short: `${months}mo`, tone: 'old', days, at: source }
  }
  const years = Math.floor(days / 365)
  return { label: `${years} year${years === 1 ? '' : 's'} inactive`, short: `${years}y`, tone: 'old', days, at: source }
}

export const ACTIVITY_TONES = {
  online: 'bg-beneficiary-light text-beneficiary-dark',
  recent: 'bg-line-soft text-muted',
  warning: 'bg-warn-bg text-warn-text',
  old: 'bg-admin-light text-admin-dark',
  neutral: 'bg-black/5 text-faint',
}
