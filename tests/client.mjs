import { createApi } from '../src/lib/api.js'
import { createMemoryStore } from '../src/lib/store.js'

process.env.STEAM_API_KEY = 'chave-de-teste'
process.env.SESSION_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'
export const ORIGIN = 'https://sgrbj.test'

/** Navegador simplificado: guarda os cookies e chama as funções de /api diretamente. */
export function createClient() {
  const cookies = new Map()
  async function fetch(path, options = {}) {
    const url = new URL(path, ORIGIN)
    const module = await import(`..${url.pathname}.js`)
    const response = await module[options.method || 'GET'](new Request(url, { ...options, headers: {
      ...options.headers, host: url.host, 'x-forwarded-proto': 'https', origin: options.origin || ORIGIN, cookie: [...cookies].map(item => item.join('=')).join('; ') } }))
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value, attributes] = /^([^=]+)=([^;]*)(.*)$/.exec(cookie)
      if (attributes.includes('Max-Age=0')) cookies.delete(name); else cookies.set(name, value)
    }
    return response
  }
  return { api: createApi({ store: createMemoryStore(), fetch }), fetch, cookies }
}
export async function signedClient() {
  const client = createClient()
  const session = await client.api.register({ name: 'Ana Teste', email: 'ana@example.com', password: 'senha-de-teste' })
  client.api.setAccessToken(session.accessToken)
  return { ...client, session }
}
