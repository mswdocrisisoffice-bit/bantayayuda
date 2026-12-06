import { useEffect, useMemo, useState } from 'react'

function fmtDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function imagesOf(item) {
  if (Array.isArray(item.image_urls) && item.image_urls.length) return item.image_urls.filter(Boolean)
  return item.image_url ? [item.image_url] : []
}

/**
 * Auto-advancing news slides for the donor dashboard. Each post can have
 * several photos, so the carousel steps through every photo of a post before
 * moving to the next post - like a short video. Dots jump between posts; the
 * arrows step one frame; hovering pauses it.
 */
export default function NewsCarousel({ items = [], intervalMs = 4000 }) {
  const [frame, setFrame] = useState(0)
  const [paused, setPaused] = useState(false)

  // One frame per photo, so a post with 3 photos shows 3 frames in a row.
  const frames = useMemo(() => {
    const out = []
    items.forEach((item, itemIndex) => {
      const images = imagesOf(item)
      if (!images.length) {
        out.push({ key: `${item.id}-none`, item, itemIndex, image: null, photoIndex: 0, photoCount: 0 })
        return
      }
      images.forEach((image, photoIndex) => {
        out.push({ key: `${item.id}-${photoIndex}`, item, itemIndex, image, photoIndex, photoCount: images.length })
      })
    })
    return out
  }, [items])

  // First frame of each post, for the dots.
  const postStarts = useMemo(() => {
    const starts = []
    frames.forEach((f, i) => {
      if (starts[f.itemIndex] == null) starts[f.itemIndex] = i
    })
    return starts
  }, [frames])

  // Keep the frame valid when posts are reloaded or removed.
  useEffect(() => {
    if (frame >= frames.length) setFrame(0)
  }, [frames.length, frame])

  useEffect(() => {
    if (frames.length <= 1 || paused) return
    const timer = setInterval(() => {
      setFrame((f) => (f + 1) % frames.length)
    }, intervalMs)
    return () => clearInterval(timer)
  }, [frames.length, intervalMs, paused])

  if (!frames.length) return null

  const current = frames[frame]
  const item = current.item
  const go = (delta) => setFrame((f) => (f + delta + frames.length) % frames.length)

  return (
    <div
      className="relative overflow-hidden rounded-card bg-gradient-to-br from-[#1c3d12] via-[#2f5417] to-[#0b2545] text-white shadow-[0_4px_14px_rgba(0,0,0,0.2)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {current.image && (
        <img
          key={current.key}
          src={current.image}
          alt=""
          className="news-slide absolute inset-0 h-full w-full object-cover opacity-45"
          loading="lazy"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-black/10" />

      <div className="relative flex min-h-[190px] flex-col justify-end p-4 sm:min-h-[220px] sm:p-6">
        <span className="mb-1.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
          News · {fmtDate(item.created_at)}
          {current.photoCount > 1 && (
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 normal-case tracking-normal">
              {current.photoIndex + 1} / {current.photoCount}
            </span>
          )}
        </span>
        <h2 className="text-base font-extrabold leading-snug sm:text-lg">{item.title}</h2>
        {item.body && (
          <p className="mt-1 line-clamp-3 max-w-xl text-[11px] leading-relaxed text-white/80 sm:text-xs">
            {item.body}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {items.map((n, i) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setFrame(postStarts[i] ?? 0)}
                aria-label={`Show news ${i + 1}`}
                aria-pressed={i === current.itemIndex}
                className={`h-1.5 rounded-full transition-all ${
                  i === current.itemIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
          {frames.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Previous photo"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-xs font-bold transition hover:bg-white/30"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Next photo"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-xs font-bold transition hover:bg-white/30"
              >
                ›
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Progress line for the current frame */}
      {frames.length > 1 && !paused && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/20">
          <div
            key={`${current.key}-progress`}
            className="h-full bg-white"
            style={{ animation: `news-progress ${intervalMs}ms linear forwards` }}
          />
        </div>
      )}
    </div>
  )
}
