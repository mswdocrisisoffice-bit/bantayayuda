// Claim codes and the text stored inside the QR image.
// A claim code doubles as the distribution serial number so it shows up in
// reports and printed records under the existing serial_number field.

const PREFIX = 'BANTAYAYUDA-CLAIM:'

/** Short, human-readable reference, e.g. BA-2026-481923. */
export function makeClaimCode() {
  const year = new Date().getFullYear()
  const unique = String(Date.now()).slice(-6)
  const check = Math.floor(Math.random() * 10)
  return `BA-${year}-${unique}${check}`
}

/** What the beneficiary's QR code contains. */
export function claimQrValue(code) {
  return `${PREFIX}${String(code || '').trim()}`
}

/** Accepts either the raw scanned text or a code typed by hand. */
export function parseClaimCode(text) {
  const raw = String(text || '').trim()
  const code = raw.toUpperCase().startsWith(PREFIX)
    ? raw.slice(PREFIX.length).trim()
    : raw
  return /^BA-\d{4}-[A-Z0-9]{6,8}$/.test(code.toUpperCase()) ? code.toUpperCase() : ''
}

/** Pull a claim code out of scanned text that may contain extra characters. */
export function findClaimCode(text) {
  const raw = String(text || '')
  const match = raw.match(/BA-\d{4}-[A-Z0-9]{6,8}/i)
  return match ? match[0].toUpperCase() : ''
}
