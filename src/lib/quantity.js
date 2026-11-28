// Quantity/amount fields accept whole numbers only — no minus sign and no
// decimals (e.g. -1000 and .5 are rejected everywhere).

/** Keep only digits while the user types. */
export function onlyDigits(value) {
  return String(value ?? '').replace(/[^0-9]/g, '')
}

/** Return a positive whole number, or null when the input is not valid. */
export function positiveWholeNumber(value) {
  const text = String(value ?? '').trim()
  if (!/^\d+$/.test(text)) return null
  const number = Number(text)
  if (!Number.isSafeInteger(number) || number <= 0) return null
  return number
}
