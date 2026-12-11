import { clearPlatformAuthorization } from './platformAuthorization.js'

const key = 'sgrbj:session:v1'

export function readSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (session?.accessToken && session?.id && session.expiresAt > Date.now()) return session
    sessionStorage.removeItem(key)
  } catch { /* Browser storage can be disabled; a fresh login still works in memory. */ }
  return null
}

export function saveSession(session) {
  const next = { ...session, expiresAt: Date.now() + session.expiresIn * 1000 }
  try { sessionStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep this session in memory. */ }
  return next
}

export function clearSession() {
  clearPlatformAuthorization()
  try { sessionStorage.removeItem(key) } catch { /* Nothing else to clear. */ }
}
