const key = 'sgrbj:platform-authorization:v1'
const redirectPlatforms = ['Steam']

export function authorizationTarget(value) {
  let url
  try { url = new URL(value) } catch { throw new Error('A plataforma não retornou um endereço de autorização válido.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('A plataforma não retornou um endereço de autorização válido.')
  }
  return url.href
}

export function rememberPlatformAuthorization(platform, userId, expiresAt) {
  if (!redirectPlatforms.includes(platform) || !userId) throw new Error('Plataforma de autorização inválida.')
  const expiry = Math.min(Date.parse(expiresAt), Date.now() + 10 * 60 * 1000)
  if (!Number.isFinite(expiry) || expiry <= Date.now()) throw new Error('A autorização expirou. Tente conectar novamente.')
  const pending = { platform, userId, expiresAt: expiry }
  try {
    sessionStorage.setItem(key, JSON.stringify(pending))
    if (!sessionStorage.getItem(key)) throw new Error('Unavailable storage')
  } catch { throw new Error('Permita o armazenamento nesta aba para manter seu acesso ao voltar da plataforma.') }
  return pending
}

export function clearPlatformAuthorization() {
  try { sessionStorage.removeItem(key) } catch { /* No persisted authorization to clear. */ }
}

export function pendingPlatformAuthorization(userId) {
  try {
    const pending = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (pending && pending.userId === userId && redirectPlatforms.includes(pending.platform) && pending.expiresAt > Date.now()) return pending
    clearPlatformAuthorization()
  } catch { clearPlatformAuthorization() }
  return null
}

export function platformErrorMessage(error, platform) {
  return error?.message || `Não foi possível consultar ${platform}. Tente novamente.`
}
