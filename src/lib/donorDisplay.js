/** Show only the first letter of a private donor's name. */
export function maskedDonorLabel(name) {
  const trimmed = String(name ?? '').trim()
  if (!trimmed) return 'Private donor'
  return `${trimmed.slice(0, 1).toUpperCase()}.`
}

/** Label used in the staff aid-assignment list and release console. */
export function donorDisplayLabel(donor) {
  const label = donor?.donor_label || donor?.donor_name
  if (!donor?.is_private) return label || 'Unnamed donor'
  return `${maskedDonorLabel(label)} (private)`
}

/**
 * Public display: only the first letter of a donor's name.
 * Already-masked values and anonymous donors are left readable.
 */
export function donorInitial(name) {
  const label = String(name ?? '').trim()
  if (!label || /^anonymous$/i.test(label)) return 'Anonymous'
  if (/^[A-Za-z]\.$/.test(label)) return label
  return `${label.slice(0, 1).toUpperCase()}.`
}

/**
 * Donor-facing recipient display: first name only.
 * Handles both "Juan Dela Cruz" and "Dela Cruz, Juan".
 */
export function firstNameOnly(name) {
  const label = String(name ?? '').trim()
  if (!label) return ''
  if (label.includes(',')) {
    return label.slice(label.indexOf(',') + 1).trim().split(/\s+/)[0] || ''
  }
  return label.split(/\s+/)[0] || ''
}
