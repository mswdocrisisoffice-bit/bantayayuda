import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { checkPortalRole, forgetRole } from '../lib/portalRole.js'

/** Blocks a dashboard when the signed-in account belongs to another portal. */
export default function PortalGuard({ role, login, children }) {
  const [checked, setChecked] = useState(false)
  const [allowed, setAllowed] = useState(false)

  useEffect(() => {
    let active = true
    checkPortalRole(role).then((result) => {
      if (!active) return
      if (!result.ok && result.user) {
        supabase.auth.signOut()
        forgetRole()
      }
      setAllowed(result.ok)
      setChecked(true)
    })
    return () => { active = false }
  }, [role])

  if (!checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream px-4">
        <p className="text-xs font-semibold text-faint">Checking your account…</p>
      </div>
    )
  }

  return allowed ? children : <Navigate to={login} replace />
}
