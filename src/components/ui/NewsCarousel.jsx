import { useEffect, useState } from 'react'

function fmtDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/**
 * Auto-advancing news slides for the donor dashboard. Each slide can show a
 * photo, a title and a short body. It advances on its own like a short video,
 * but the dots and arrows let the viewer jump around, and hovering pauses it.
 */
export default function NewsCarousel({ items = [], intervalMs = 5000 }) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  // Keep the index valid when items are reloaded or removed.
  useEffect(() => {
    if (index >= items.length) setIndex(0)
  }, [items.length, index])

  useEffect(() => {
    if (items.length <= 1 || paused) return
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % items.length)
    }, intervalMs)
    return () => clearInterval(timer)
  }, [items.length, intervalMs, paused])

  if (!items.length) return null

  const item = items[index]
  const go = (delta) => setIndex((i) => (i + delta + items.length) % items.length)

  return (
    <div
      className="relative overflow-hidden rounded-card bg-gradient-to-br from-[#1c3d12] via-[#2f5417] to-[#0b2545] text-white shadow-[0_4px_14px_rgba(0,0,0,0.2)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {item.image_url && (
        <img
          src={item.image_url}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-45"
          loading="lazy"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-black/10" />

      <div key={item.id} className="news-slide relative flex min-h-[190px] flex-col justify-end p-4 sm:min-h-[220px] sm:p-6">
        <span className="mb-1.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
          News · {fmtDate(item.created_at)}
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
                onClick={() => setIndex(i)}
                aria-label={`Show news ${i + 1}`}
                aria-pressed={i === index}
                className={`h-1.5 rounded-full transition-all ${
                  i === index ? 'w-5 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
          {items.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Previous news"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-xs font-bold transition hover:bg-white/30"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Next news"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-xs font-bold transition hover:bg-white/30"
              >
                ›
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Progress line for the current slide */}
      {items.length > 1 && !paused && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/20">
          <div
            key={`${item.id}-progress`}
            className="h-full bg-white"
            style={{ animation: `news-progress ${intervalMs}ms linear forwards` }}
          />
        </div>
      )}
    </div>
  )
}
