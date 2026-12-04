// Accent color preference for the beneficiary portal.
// The colour is saved on this device and exposed as CSS variables so the
// Tailwind `beneficiary` palette follows the choice everywhere.
const STORAGE_KEY = 'bantayayuda-accent'
const ACCENT_EVENT = 'bantayayuda:accent'
export const DEFAULT_ACCENT = 'blue'

export const ACCENT_PRESETS = [
  { id: 'blue', name: 'Blue', primary: '#1d5fa8' },
  { id: 'green', name: 'Green', primary: '#2f855a' },
  { id: 'teal', name: 'Teal', primary: '#0e7490' },
  { id: 'violet', name: 'Violet', primary: '#6d28d9' },
  { id: 'rose', name: 'Rose', primary: '#be185d' },
  { id: 'amber', name: 'Amber', primary: '#b45309' },
]

function normalizeHex(value) {
  if (typeof value !== 'string') return null
  let hex = value.trim().replace(/^#/, '')
  if (hex.length === 3) hex = hex.split('').map((char) => char + char).join('')
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null
  return `#${hex.toLowerCase()}`
}

function hexToRgb(hex) {
  const normalized = normalizeHex(hex) || '#1d5fa8'
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  }
}

function channels(hex) {
  const { r, g, b } = hexToRgb(hex)
  return `${r} ${g} ${b}`
}

function mix(hex, target, amount) {
  const { r, g, b } = hexToRgb(hex)
  const blend = (channel) => Math.round(channel + (target - channel) * amount)
  const toHex = (channel) => channel.toString(16).padStart(2, '0')
  return `#${toHex(blend(r))}${toHex(blend(g))}${toHex(blend(b))}`
}

function makeAccent(primary, id, name) {
  const base = normalizeHex(primary) || '#1d5fa8'
  return {
    id,
    name,
    primary: base,
    dark: mix(base, 0, 0.22),
    light: mix(base, 255, 0.88),
    border: mix(base, 255, 0.7),
    onDark: mix(base, 255, 0.58),
  }
}

function customAccent(primary) {
  const base = normalizeHex(primary) || '#1d5fa8'
  return makeAccent(base, `custom:${base}`, 'Custom')
}

/** Turn a saved value (preset id, `custom:#hex`, or raw hex) into a palette. */
export function resolveAccent(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (raw.startsWith('custom:')) return customAccent(raw.slice(7))
  if (raw.startsWith('#')) return customAccent(raw)
  const preset = ACCENT_PRESETS.find((item) => item.id === raw) || ACCENT_PRESETS[0]
  return makeAccent(preset.primary, preset.id, preset.name)
}

export function getAccentValue() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

export function applyAccent(value, { persist = true, notify = true } = {}) {
  const accent = resolveAccent(value)
  const root = document.documentElement
  const vars = {
    '--beneficiary': accent.primary,
    '--beneficiary-rgb': channels(accent.primary),
    '--beneficiary-dark': accent.dark,
    '--beneficiary-dark-rgb': channels(accent.dark),
    '--beneficiary-light': accent.light,
    '--beneficiary-light-rgb': channels(accent.light),
    '--beneficiary-border': accent.border,
    '--beneficiary-border-rgb': channels(accent.border),
    '--beneficiary-on-dark': accent.onDark,
  }
  for (const [key, val] of Object.entries(vars)) {
    root.style.setProperty(key, val)
  }
  root.dataset.accent = accent.id
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, accent.id)
    } catch {
      // Storage can be blocked; the colour still applies for this session.
    }
  }
  if (notify) {
    window.dispatchEvent(new CustomEvent(ACCENT_EVENT, { detail: accent.id }))
  }
  return accent
}

// Called once at start-up so the saved colour is active before the app renders.
export function initAccent() {
  return applyAccent(getAccentValue(), { persist: false, notify: false })
}

export { ACCENT_EVENT, STORAGE_KEY }
