import { useEffect, useState } from 'react'
import {
  ACCENT_EVENT,
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  applyAccent,
  getAccentValue,
  resolveAccent,
} from '../../lib/accent.js'

/**
 * Preset swatches plus a custom colour picker. The choice is stored on this
 * device and applied through the `--beneficiary-*` CSS variables.
 */
export default function ColorPicker({ className = '' }) {
  const [value, setValue] = useState(() => getAccentValue())
  const accent = resolveAccent(value)

  useEffect(() => {
    function sync(event) {
      setValue(event.detail)
    }
    window.addEventListener(ACCENT_EVENT, sync)
    return () => window.removeEventListener(ACCENT_EVENT, sync)
  }, [])

  function choose(next) {
    const applied = applyAccent(next)
    setValue(applied.id)
  }

  const isPreset = ACCENT_PRESETS.some((preset) => preset.id === value)

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        {ACCENT_PRESETS.map((preset) => {
          const active = value === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => choose(preset.id)}
              aria-label={preset.name}
              aria-pressed={active}
              title={preset.name}
              className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold text-white transition ${
                active
                  ? 'scale-110 border-ink ring-2 ring-beneficiary ring-offset-2 ring-offset-transparent'
                  : 'border-line hover:scale-105'
              }`}
              style={{ background: preset.primary }}
            >
              {active ? '✓' : ''}
            </button>
          )
        })}

        <label className="ml-1 flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-2 py-1.5">
          <input
            type="color"
            value={accent.primary}
            onChange={(event) => choose(`custom:${event.target.value}`)}
            aria-label="Choose a custom accent color"
            className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
          />
          <span className="text-[11px] font-bold text-faint">
            {isPreset ? accent.name : 'Custom'}
          </span>
        </label>
      </div>

      {value !== DEFAULT_ACCENT && (
        <button
          type="button"
          onClick={() => choose(DEFAULT_ACCENT)}
          className="mt-2 text-[11px] font-bold text-faint underline-offset-2 hover:text-ink hover:underline"
        >
          Reset to default
        </button>
      )}
    </div>
  )
}
