import { supabase } from './supabase.js'

/** How many comments the admin inbox keeps in memory at once. */
export const ADMIN_COMMENT_LIMIT = 250

/** Load every active (not archived) donor and beneficiary comment. */
export async function fetchAdminComments(limit = ADMIN_COMMENT_LIMIT) {
  const { data, error } = await supabase
    .from('donation_flags')
    .select('*')
    .neq('status', 'archived')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

/**
 * Names for the people behind a comment. Donors come from profiles; households
 * use the household head from the beneficiaries table when it exists.
 * Returns a map keyed by profile id.
 */
export async function fetchPeopleDirectory() {
  const [profilesRes, householdsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, email, username, role')
      .in('role', ['donor', 'beneficiary']),
    supabase.from('beneficiaries').select('id, household_head, barangay'),
  ])

  if (profilesRes.error) throw profilesRes.error

  // The household table may be unavailable in an older database. The profile
  // name is still enough to show who sent the message.
  const households = new Map(
    (householdsRes.data || []).map((row) => [row.id, row])
  )

  const map = {}
  for (const profile of profilesRes.data || []) {
    const household = households.get(profile.id)
    const fallback = profile.full_name || profile.username || profile.email
    map[profile.id] = {
      id: profile.id,
      role: profile.role,
      name:
        household?.household_head ||
        fallback ||
        (profile.role === 'donor' ? 'Unnamed donor' : 'Unnamed household'),
      email: profile.email || '',
      barangay: household?.barangay || '',
    }
  }
  return map
}

/** Who wrote a comment, with a safe fallback when the profile is missing. */
export function commentSender(flag, people = {}) {
  const isBeneficiary = flag.kind === 'beneficiary' || Boolean(flag.beneficiary_id)
  const id = isBeneficiary ? flag.beneficiary_id : flag.donor_id
  const person = people[id]
  return {
    id,
    kind: isBeneficiary ? 'beneficiary' : 'donor',
    role: isBeneficiary ? 'beneficiary' : 'donor',
    name:
      person?.name ||
      (isBeneficiary ? 'A beneficiary household' : 'A donor'),
    email: person?.email || '',
    barangay: person?.barangay || '',
  }
}

export async function replyToComment(flagId, reply) {
  const text = String(reply || '').trim()
  if (!flagId || !text) return
  const { error } = await supabase
    .from('donation_flags')
    .update({
      admin_reply: text,
      replied_at: new Date().toISOString(),
    })
    .eq('id', flagId)
  if (error) throw error
}

export async function archiveComment(flagId) {
  if (!flagId) return
  const { error } = await supabase
    .from('donation_flags')
    .update({ status: 'archived', archived_at: new Date().toISOString() })
    .eq('id', flagId)
  if (error) throw error
}

/**
 * Send a brand-new message to a donor or household. The database function
 * checks admin access and writes a notification for the recipient, so the
 * message appears in their own notification bell.
 */
export async function sendAdminMessage(recipientId, body, title) {
  const text = String(body || '').trim()
  if (!recipientId || !text) return
  const { error } = await supabase.rpc('admin_send_message', {
    p_recipient: recipientId,
    p_body: text,
    p_title: title || 'Message from the MSWDO',
  })
  if (error) throw error
}

/** Admin messages already sent, newest first. Missing table = empty list. */
export async function fetchSentAdminMessages(limit = 100) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('type', 'admin_message')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) {
    if (error.code === '42P01' || /notifications/i.test(error.message || '')) return []
    throw error
  }
  return data || []
}
