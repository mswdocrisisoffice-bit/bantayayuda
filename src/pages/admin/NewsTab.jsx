import { useEffect, useRef, useState } from 'react'
import Card from '../../components/ui/Card.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { supabase } from '../../lib/supabase.js'
import { icons } from './AdminDashboard.jsx'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

const input =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none transition focus:border-admin focus:ring-2 focus:ring-admin/20'

export default function NewsTab() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [files, setFiles] = useState([])
  const [previews, setPreviews] = useState([])
  const [published, setPublished] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [confirmId, setConfirmId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const fileRef = useRef(null)

  async function load() {
    setLoading(true)
    const { data, error: loadError } = await supabase
      .from('news')
      .select('*')
      .order('created_at', { ascending: false })
    setRows(data || [])
    if (loadError) {
      setError(
        /does not exist|schema cache|relation/i.test(loadError.message || '')
          ? 'News is not set up in the database yet. Run supabase/migrations/20261211_news.sql in the Supabase SQL Editor.'
          : loadError.message
      )
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  function pickFiles(e) {
    const picked = Array.from(e.target.files || [])
    setFiles(picked)
    setPreviews(picked.map((f) => URL.createObjectURL(f)))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError('Please add a title.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')

    let imageUrls = []
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i]
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const path = `${Date.now()}-${i}-${safeName}`
      const { error: uploadError } = await supabase.storage
        .from('news')
        .upload(path, file, { upsert: false, contentType: file.type })
      if (uploadError) {
        setSaving(false)
        setError(`Could not upload photo ${i + 1}: ${uploadError.message}`)
        return
      }
      imageUrls.push(supabase.storage.from('news').getPublicUrl(path).data.publicUrl)
    }

    const { data: userData } = await supabase.auth.getUser()
    const payload = {
      title: cleanTitle,
      body: body.trim() || null,
      image_url: imageUrls[0] || null,
      image_urls: imageUrls.length ? imageUrls : null,
      published,
      created_by: userData?.user?.id || null,
    }
    let { error: insertError } = await supabase.from('news').insert(payload)
    if (insertError && /image_urls|column/i.test(insertError.message || '')) {
      // The multi-photo migration has not been run yet; keep the first photo.
      const { image_urls, ...legacy } = payload
      ;({ error: insertError } = await supabase.from('news').insert(legacy))
    }
    setSaving(false)

    if (insertError) {
      setError(insertError.message)
      return
    }

    setTitle('')
    setBody('')
    setFiles([])
    setPreviews([])
    setPublished(true)
    if (fileRef.current) fileRef.current.value = ''
    setNotice('News posted.')
    load()
  }

  async function togglePublished(row) {
    setBusyId(row.id)
    setError('')
    const { error: updateError } = await supabase
      .from('news')
      .update({ published: !row.published })
      .eq('id', row.id)
    setBusyId(null)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, published: !r.published } : r)))
  }

  async function deleteRow(row) {
    setBusyId(row.id)
    setError('')
    const { error: deleteError } = await supabase.from('news').delete().eq('id', row.id)
    setBusyId(null)
    setConfirmId(null)
    if (deleteError) {
      setError(deleteError.message)
      return
    }

    // Best effort: also remove the uploaded photos.
    const photos = Array.isArray(row.image_urls) && row.image_urls.length
      ? row.image_urls
      : row.image_url ? [row.image_url] : []
    const marker = '/object/public/news/'
    const paths = photos
      .map((url) => {
        const idx = String(url).indexOf(marker)
        return idx === -1 ? null : decodeURIComponent(String(url).slice(idx + marker.length))
      })
      .filter(Boolean)
    if (paths.length) await supabase.storage.from('news').remove(paths)

    setRows((prev) => prev.filter((r) => r.id !== row.id))
    setNotice('News deleted.')
  }

  return (
    <div className="w-full max-w-none">
      <PageBanner
        title="News"
        description="Post short updates with a photo. They appear in the donor dashboard as an auto-advancing carousel."
        icon={<Icon path={icons.news} className="h-6 w-6 sm:h-7 sm:w-7" />}
        className="mb-3"
      />

      {notice && (
        <div className="mb-3 rounded-lg bg-beneficiary-light px-4 py-2.5 text-xs font-semibold text-beneficiary-dark">
          ✓ {notice}
        </div>
      )}
      {error && (
        <div className="mb-3 rounded-lg bg-warn-bg px-4 py-2.5 text-xs font-semibold text-warn-text">{error}</div>
      )}

      {/* New post */}
      <Card className="mb-4 p-4 sm:p-5">
        <h2 className="text-sm font-bold text-ink">Post news</h2>
        <p className="mb-4 text-[11px] text-faint">Keep it short - the donor dashboard shows a few lines only.</p>

        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-ink">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="e.g. Relief goods reached Brgy. San Miguel"
              className={input}
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-ink">Short update</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              maxLength={600}
              placeholder="What happened, who helped, and where."
              className={`${input} resize-none`}
            />
          </label>

          <div>
            <span className="mb-1 block text-xs font-bold text-ink">Photos (optional)</span>
            <input ref={fileRef} type="file" accept="image/*" multiple onChange={pickFiles} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-lg border-2 border-line bg-white px-4 py-2 text-xs font-bold text-ink transition hover:border-admin hover:bg-admin-light hover:text-admin-dark"
            >
              {files.length ? 'Change photos' : 'Choose photos'}
            </button>
            {previews.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {previews.map((src, i) => (
                  <img key={src} src={src} alt={`Preview ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                ))}
              </div>
            )}
            {files.length > 1 && (
              <p className="mt-1 text-[11px] text-faint">
                {files.length} photos - automatic nga mag-next2 ni sa donor dashboard.
              </p>
            )}
          </div>

          <div className="flex flex-col justify-end gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-muted">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              Show in the donor dashboard
            </label>
            <button
              type="submit"
              disabled={saving}
              className="w-fit rounded-lg bg-admin px-5 py-2.5 text-sm font-bold text-white transition hover:bg-admin-dark disabled:opacity-60"
            >
              {saving ? 'Posting…' : 'Post news'}
            </button>
          </div>
        </form>
      </Card>

      {/* Existing posts */}
      <Card className="p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-bold text-ink">Posted news</h2>
        {loading ? (
          <p className="text-xs text-faint">Loading news…</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-faint">No news yet. The first post will show on the donor dashboard.</p>
        ) : (
          <div className="divide-y divide-line-soft">
            {rows.map((row) => (
              <div key={row.id} className="flex flex-wrap items-start gap-3 py-3">
                {(() => {
                  const photos = Array.isArray(row.image_urls) && row.image_urls.length
                    ? row.image_urls
                    : row.image_url ? [row.image_url] : []
                  if (!photos.length) {
                    return (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-black/5 text-faint">
                        <Icon path={icons.news} className="h-5 w-5" />
                      </span>
                    )
                  }
                  return (
                    <span className="relative h-16 w-16 shrink-0">
                      <img src={photos[0]} alt="" className="h-16 w-16 rounded-lg object-cover" />
                      {photos.length > 1 && (
                        <span className="absolute bottom-1 right-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[9px] font-bold text-white">
                          +{photos.length - 1}
                        </span>
                      )}
                    </span>
                  )
                })()}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink">{row.title}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        row.published ? 'bg-donor-light text-donor-dark' : 'bg-black/5 text-faint'
                      }`}
                    >
                      {row.published ? 'Published' : 'Hidden'}
                    </span>
                  </div>
                  {row.body && <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">{row.body}</p>}
                  <div className="mt-0.5 text-[11px] text-faint">{fmtDateTime(row.created_at)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => togglePublished(row)}
                    disabled={busyId === row.id}
                    className="rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-ink transition hover:border-admin hover:text-admin-dark disabled:opacity-50"
                  >
                    {row.published ? 'Hide' : 'Publish'}
                  </button>
                  {confirmId === row.id ? (
                    <>
                      <span className="text-[11px] font-bold text-admin-dark">Delete?</span>
                      <button
                        type="button"
                        onClick={() => deleteRow(row)}
                        disabled={busyId === row.id}
                        className="rounded-lg bg-admin px-3 py-1.5 text-[11px] font-bold text-white hover:bg-admin-dark disabled:opacity-50"
                      >
                        {busyId === row.id ? 'Deleting…' : 'Yes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-faint hover:text-ink"
                      >
                        No
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(row.id)}
                      disabled={busyId === row.id}
                      className="rounded-lg border border-admin/40 bg-white px-3 py-1.5 text-[11px] font-bold text-admin-dark transition hover:bg-admin-light disabled:opacity-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
