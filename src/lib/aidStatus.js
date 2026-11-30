// One label/tone per aid record, shared by the beneficiary dashboard, aid
// history, and the staff release console.
//
// Aid is created by staff with status 'confirmed'. The QR is the hand-over
// confirmation: released_at is set when staff scan it at the distribution
// table. Older records without released_at are simply "Ready to claim".
export function aidStatus(row) {
  if (!row) return { label: 'Ready to claim', tone: 'transit', released: false }

  if (row.archived_at) return { label: 'Archived', tone: 'neutral', released: !!row.released_at }
  if (String(row.status || '').toLowerCase() === 'rejected') {
    return { label: 'Rejected', tone: 'rejected', released: false }
  }
  if (row.released_at) return { label: 'Released', tone: 'confirmed', released: true }
  if (String(row.status || '').toLowerCase() === 'pending') {
    return { label: 'Pending review', tone: 'pending', released: false }
  }
  return { label: 'Ready to claim', tone: 'transit', released: false }
}
