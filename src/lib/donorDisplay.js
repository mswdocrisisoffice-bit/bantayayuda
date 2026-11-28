/** Show only the first letter of a private donor's name. */
export function maskedDonorLabel(name) {
  const trimmed = String(name ?? '').trim()
  if (!trimmed) return 'Private donor'
  return `${trimmed.slice(0, 1).toUpperCase()}.`
}

/** Label used in the claim donor picker and staff claim review. */
export function donorDisplayLabel(donor) {
  const label = donor?.donor_label || donor?.donor_name
  if (!donor?.is_private) return label || 'Unnamed donor'
  return `${maskedDonorLabel(label)} (private)`
}
