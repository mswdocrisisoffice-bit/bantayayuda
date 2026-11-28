import { useCallback, useEffect, useRef, useState } from 'react'
import { findClaimCode } from '../lib/claimQr.js'

/**
 * Reads a claim QR with the device camera where the browser supports it
 * (Chrome/Edge Android). Everywhere else the staff member can type or paste
 * the code printed under the QR, so scanning is never the only way.
 */
export default function QrScanField({ onDetected }) {
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const frameRef = useRef(0)

  const stop = useCallback(() => {
    cancelAnimationFrame(frameRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setScanning(false)
  }, [])

  useEffect(() => () => {
    cancelAnimationFrame(frameRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  async function start() {
    setError('')
    if (typeof BarcodeDetector === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera scanning is not supported here. Type the code under the QR instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      streamRef.current = stream
      setScanning(true)
    } catch {
      setError('Could not open the camera. Type the code under the QR instead.')
    }
  }

  useEffect(() => {
    if (!scanning) return
    const video = videoRef.current
    if (!video) return

    video.srcObject = streamRef.current
    const playing = video.play()
    if (playing?.catch) playing.catch(() => {})

    let detector
    try {
      detector = new BarcodeDetector({ formats: ['qr_code'] })
    } catch {
      setError('QR scanning is unavailable. Type the code instead.')
      stop()
      return
    }

    let active = true
    async function tick() {
      if (!active) return
      try {
        const codes = await detector.detect(video)
        const found = findClaimCode(codes?.[0]?.rawValue)
        if (found) {
          onDetected(found)
          stop()
          return
        }
      } catch {
        // A frame can fail while the camera focuses — keep trying.
      }
      frameRef.current = requestAnimationFrame(tick)
    }
    frameRef.current = requestAnimationFrame(tick)

    return () => {
      active = false
      cancelAnimationFrame(frameRef.current)
    }
  }, [scanning, onDetected, stop])

  return (
    <div>
      <button
        type="button"
        onClick={scanning ? stop : start}
        className="shrink-0 rounded-lg border border-beneficiary px-3 py-2 text-xs font-bold text-beneficiary-dark transition hover:bg-beneficiary-light"
      >
        {scanning ? 'Stop scanner' : 'Scan QR'}
      </button>

      {scanning && (
        <div className="mt-2 overflow-hidden rounded-lg border border-line bg-black">
          <video ref={videoRef} playsInline muted className="h-40 w-full object-cover" />
          <p className="bg-black/80 px-2 py-1 text-center text-[10px] text-white">
            Point the camera at the beneficiary's claim QR
          </p>
        </div>
      )}

      {error && <p className="mt-2 text-[11px] font-semibold text-warn-text">{error}</p>}
    </div>
  )
}
