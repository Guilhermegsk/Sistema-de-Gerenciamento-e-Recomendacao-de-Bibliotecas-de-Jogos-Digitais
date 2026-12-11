import { badRequest, json, owner, PlatformError, publicOrigin } from './http.js'
import { clearSealed, cookieName, readSealed, vaultConfigured, writeSealed } from './vault.js'
import { steamConfigured } from './steam.js'
import { refresh } from './playstation.js'

const DAY = 86400
const KINDS = { Steam: { kind: 'steam', seconds: 180 * DAY }, PlayStation: { kind: 'psn', seconds: 60 * DAY } }
const secure = request => publicOrigin(request).startsWith('https:')
function kindOf(platform) {
  if (typeof platform !== 'string' || !Object.hasOwn(KINDS, platform)) throw badRequest('Esta plataforma não possui um conector.')
  return KINDS[platform]
}

export function capabilities() {
  const psn = vaultConfigured()
  // Definida pelo servidor de desenvolvimento: o login em janela separada só existe no próprio computador.
  const window = process.env.SGRBJ_LOGIN_WINDOW === '1'
  const steam = psn && (window || steamConfigured())
  const missing = { supported: false, configured: false, loginAvailable: false, authentication: 'unavailable' }
  return [
    { platform: 'Steam', supported: true, configured: steam, loginAvailable: steam, authentication: window ? 'browser' : 'openid' },
    { platform: 'PlayStation', supported: true, configured: psn, loginAvailable: psn, authentication: window ? 'browser' : 'npsso' },
    { platform: 'Xbox', ...missing }, { platform: 'Epic Games', ...missing },
  ]
}
export function connections(request) {
  if (!vaultConfigured()) return []
  return Object.keys(KINDS).flatMap(platform => {
    const account = readSealed(request, cookieName(KINDS[platform].kind, owner(request)))
    return account ? [{ platform, accountId: account.accountId }] : []
  })
}
export function saveAccount(request, platform, ownerId, account) {
  const { kind, seconds } = kindOf(platform)
  return writeSealed(request, cookieName(kind, ownerId), account, seconds, secure(request))
}
export const removeAccount = (request, platform) => clearSealed(request, cookieName(kindOf(platform).kind, owner(request)), secure(request))

/** Executa a consulta com a sessão da conta vinculada, renovando-a quando necessário. */
export async function withAccount(request, platform, action) {
  const ownerId = owner(request)
  let current = readSealed(request, cookieName(kindOf(platform).kind, ownerId)), cookies = []
  if (!current) throw new PlatformError(401, `Conecte sua conta ${platform} antes de consultar seus jogos.`, { expired: true })
  try {
    if (platform === 'Steam' && current.accessToken && current.expiresAt < Date.now() + 60_000) {
      // A sessão web da Steam dura cerca de um dia e não é renovável.
      if (!steamConfigured()) throw new PlatformError(401, 'Sua sessão Steam expirou. Entre na Steam novamente para atualizar seus jogos.', { expired: true })
      current = { accountId: current.accountId }
    }
    if (platform === 'PlayStation' && current.expiresAt < Date.now() + 60_000) {
      current = await refresh(current)
      cookies = saveAccount(request, platform, ownerId, current)
    }
    return json(await action(current), { cookies })
  } catch (error) {
    // A sessão renovada precisa ser guardada mesmo quando a consulta seguinte falha.
    if (error instanceof PlatformError) error.cookies = error.expired ? removeAccount(request, platform) : cookies
    throw error
  }
}

const STATE = 'sgrbj_steam_state'
export const saveState = (request, state) => writeSealed(request, STATE, state, 600, secure(request))
export const readState = request => readSealed(request, STATE)
export const clearState = request => clearSealed(request, STATE, secure(request))
