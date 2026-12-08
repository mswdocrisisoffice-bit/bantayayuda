import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { findClaimCode } from '../lib/claimQr.js'

/**
 * Reads a claim QR with any device camera (phone, tablet or laptop).
 *
 * The native BarcodeDetector is used when the browser has it (fast on
 * Chrome/Edge Android). Everywhere else we decode frames from the video with
 * jsQR, so a laptop webcam works too. Typing the code under the QR always
 * remains an option.
 */
export default function QrScanField({ onDetected }) {
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const timerRef = useRef(0)

  const stop = useCallback(() => {
    clearTimeout(timerRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setScanning(false)
  }, [])

  useEffect(() => () => {
    clearTimeout(timerRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  async function start() {
    setError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera is not available in this browser. Type the code under the QR instead.')
      return
    }

    // Prefer the rear camera with a sharp image, but fall back step by step so
    // laptops with only a front webcam (or a low-res camera) still work.
    const attempts = [
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
      { video: { facingMode: { ideal: 'environment' } } },
      { video: { width: { ideal: 1280 }, height: { ideal: 720 } } },
      { video: true },
    ]
    let stream = null
    let lastError = null
    for (const constraints of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints)
        break
      } catch (err) {
        lastError = err
      }
    }

    if (!stream) {
      const message =
        lastError?.name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow the camera in the browser, or type the code instead.'
          : 'Could not open the camera. Type the code under the QR instead.'
      setError(message)
      return
    }

    streamRef.current = stream
    setScanning(true)
  }

  useEffect(() => {
    if (!scanning) return undefined
    const video = videoRef.current
    if (!video) return undefined

    video.srcObject = streamRef.current
    const playing = video.play()
    if (playing?.catch) playing.catch(() => {})

    // Off-screen canvas for browsers without BarcodeDetector.
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })

    let detector = null
    if (typeof BarcodeDetector !== 'undefined') {
      try {
        detector = new BarcodeDetector({ formats: ['qr_code'] })
      } catch {
        detector = null
      }
    }

    let active = true
    async function tick() {
      if (!active) return

      if (video.readyState >= 2 && video.videoWidth > 0) {
        let raw = ''
        if (detector) {
          try {
            const codes = await detector.detect(video)
            raw = codes?.[0]?.rawValue || ''
          } catch {
            // A frame can fail while the camera focuses — keep trying.
          }
        }
        if (!raw && context) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const image = context.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(image.data, image.width, image.height, {
            inversionAttempts: 'dontInvert',
          })
          raw = result?.data || ''
        }

        const found = findClaimCode(raw)
        if (found) {
          onDetected(found)
          stop()
          return
        }
      }

      timerRef.current = setTimeout(tick, 120)
    }
    tick()

    return () => {
      active = false
      clearTimeout(timerRef.current)
    }
  }, [scanning, onDetected, stop])

  return (
    <div>
      <button
        type="button"
        onClick={scanning ? stop : start}
        className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold text-white shadow-sm transition ${
          scanning ? 'bg-red-600 hover:bg-red-700' : 'bg-beneficiary hover:bg-beneficiary-dark'
        }`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          {scanning ? (
            <><rect x="6" y="6" width="12" height="12" rx="1" /><path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2" /></>
          ) : (
            <><path d="M3 7V5a2 2 0 0 1 2-2h2" /><path d="M17 3h2a2 2 0 0 1 2 2v2" /><path d="M21 17v2a2 2 0 0 1-2 2h-2" /><path d="M7 21H5a2 2 0 0 1-2-2v-2" /><rect x="7" y="7" width="10" height="10" rx="1" /></>
          )}
        </svg>
        {scanning ? 'Stop scanner' : 'Scan QR with camera'}
      </button>

      {scanning && (
        <div className="mt-2 overflow-hidden rounded-lg border border-line bg-black">
          <video ref={videoRef} playsInline muted className="h-56 w-full object-contain sm:h-64" />
          <p className="bg-black/80 px-2 py-1 text-center text-[10px] text-white">
            Hold the QR steady inside the frame, with enough light
          </p>
        </div>
      )}

      {error && <p className="mt-2 text-[11px] font-semibold text-warn-text">{error}</p>}
    </div>
  )
}
