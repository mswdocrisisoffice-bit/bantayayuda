import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { claimQrValue } from '../lib/claimQr.js'

/** QR + readable code for a claim. Staff verify it in Review distributions. */
export default function ClaimQr({ code, size = 132, compact = false }) {
  const [copied, setCopied] = useState(false)
  if (!code) return null

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className={`flex flex-col items-center ${compact ? '' : 'gap-2'}`}>
      <div className="inline-block rounded-xl border border-line bg-white p-2.5 shadow-sm">
        <QRCodeSVG value={claimQrValue(code)} size={size} level="M" />
      </div>
      <div className="mt-2 text-center">
        <div className="font-mono text-[11px] font-bold tracking-wide text-ink">{code}</div>
        <button
          type="button"
          onClick={copyCode}
          className="mt-1 text-[10px] font-semibold text-beneficiary-dark hover:underline"
        >
          {copied ? 'Copied ✓' : 'Copy code'}
        </button>
      </div>
    </div>
  )
}
