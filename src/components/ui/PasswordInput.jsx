import { useState } from 'react'

const eye = <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>
const eyeOff = (
  <>
    <path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.2 3.2" />
    <path d="M6.2 6.2C3.5 8 2 12 2 12s3.5 8 10 8a10.6 10.6 0 0 0 4.9-1.2" />
    <path d="M10.6 10.6a3 3 0 0 0 4.2 4.2" />
    <path d="M3 3l18 18" />
  </>
)

/**
 * Password field with a show/hide button, so a mistyped password is visible
 * before the form is submitted.
 */
export default function PasswordInput({ className = '', label, ...props }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="relative">
      {label && <span className="sr-only">{label}</span>}
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        aria-label={label || props.placeholder}
        className={`${className} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-faint transition hover:text-ink"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
          {visible ? eyeOff : eye}
        </svg>
      </button>
    </div>
  )
}
