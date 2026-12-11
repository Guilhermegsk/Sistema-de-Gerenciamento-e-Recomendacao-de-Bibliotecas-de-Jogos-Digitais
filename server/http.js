/** Erro que pode ser mostrado ao usuário. */
export class PlatformError extends Error {
  constructor(status, message, { expired = false } = {}) {
    super(message)
    this.status = status
    this.expired = expired
    this.cookies = []
  }
}
export const badRequest = message => new PlatformError(400, message)
export const unavailable = message => new PlatformError(502, message)

/** Endereço público do site, atrás do proxy da Vercel ou em desenvolvimento. */
export function publicOrigin(request) {
  if (process.env.PUBLIC_URL) return new URL(process.env.PUBLIC_URL).origin
  const url = new URL(request.url)
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0] || url.protocol.replace(':', '')
  return `${protocol}://${host}`
}

export function json(data, { status = 200, cookies = [] } = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  cookies.forEach(cookie => headers.append('Set-Cookie', cookie))
  return new Response(JSON.stringify(data), { status, headers })
}

/** Só aceita alterações pedidas pelas páginas deste mesmo site. */
export function endpoint(action) {
  return async request => {
    try {
      if (request.method !== 'GET' && request.headers.get('origin') !== publicOrigin(request)) {
        throw new PlatformError(403, 'Solicitação recusada: origem diferente do site.')
      }
      return await action(request)
    } catch (error) {
      if (error instanceof PlatformError) {
        return json({ message: error.message, expired: error.expired }, { status: error.status, cookies: error.cookies })
      }
      // Mensagens externas podem conter credenciais: registra só o tipo.
      console.error('Falha inesperada na integração:', error?.name)
      return json({ message: 'Não foi possível concluir a consulta à plataforma.' }, { status: 500 })
    }
  }
}

export async function body(request) {
  const text = await request.text()
  if (text.length > 200_000) throw new PlatformError(413, 'Solicitação muito grande.')
  let data
  try { data = JSON.parse(text) } catch { data = null }
  if (!data || typeof data !== 'object') throw badRequest('Solicitação inválida.')
  return data
}

/** Identificador da conta local que está usando o navegador. */
export function owner(request) {
  const id = request.headers.get('x-sgrbj-account') || ''
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new PlatformError(400, 'Entre na sua conta para usar as plataformas.')
  return id
}

export async function call(url, options = {}) {
  try { return await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), ...options }) }
  catch { throw unavailable('Não foi possível consultar a plataforma. Os dados anteriores foram preservados.') }
}

export async function getJson(url, options) {
  const response = await call(url, options)
  if (response.status === 429) {
    throw new PlatformError(429, 'A plataforma limitou as consultas por alguns minutos. Os dados anteriores foram preservados.')
  }
  let data = null
  if (response.ok) { try { data = await response.json() } catch { /* tratado abaixo */ } }
  if (!data || data.error) {
    const error = unavailable('Não foi possível consultar a plataforma. Os dados anteriores foram preservados.')
    error.upstream = response.status
    throw error
  }
  return data
}
