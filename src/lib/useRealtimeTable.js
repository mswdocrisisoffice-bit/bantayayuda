import { useEffect, useRef } from 'react'
import { supabase } from './supabase.js'

/**
 * Call `onChange` whenever rows in a Supabase table change
 * (insert / update / delete), so an open screen can refresh itself.
 *
 * The callback is debounced because one save can touch several rows (for
 * example a donation updating inventory), and we only want one reload.
 *
 * Requires the table to be in the `supabase_realtime` publication, e.g.
 * supabase/migrations/20261214_inventory_realtime.sql for `inventory`.
 */
export function useRealtimeTable(table, onChange, { enabled = true, debounceMs = 400 } = {}) {
  const cbRef = useRef(onChange)
  useEffect(() => { cbRef.current = onChange }, [onChange])

  useEffect(() => {
    if (!enabled || !table) return undefined

    let timer = null
    // A unique topic per mount: supabase.channel() reuses a channel with the
    // same topic, and adding a listener after it is subscribed throws.
    const channel = supabase
      .channel(`realtime-${table}-${Math.random().toString(36).slice(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          timer = null
          cbRef.current?.()
        }, debounceMs)
      })
      .subscribe()

    return () => {
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [table, enabled, debounceMs])
}
