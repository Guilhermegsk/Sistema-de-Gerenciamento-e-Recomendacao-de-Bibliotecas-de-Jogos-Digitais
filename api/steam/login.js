import { randomBytes } from 'node:crypto'
import { saveState } from '../../server/accounts.js'
import { endpoint, json, owner, PlatformError, publicOrigin } from '../../server/http.js'
import { loginUrl, steamConfigured } from '../../server/steam.js'

export const POST = endpoint(request => {
  if (!steamConfigured()) throw new PlatformError(503, 'A integração com a Steam não está configurada neste site.')
  const state = { value: randomBytes(32).toString('base64url'), owner: owner(request) }
  const origin = publicOrigin(request)
  return json({
    authorizationUrl: loginUrl(`${origin}/api/steam/callback?state=${state.value}`, `${origin}/`),
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  }, { cookies: saveState(request, state) })
})
