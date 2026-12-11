import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { PlatformError } from './http.js'

// Um cookie comporta cerca de 4 KB; os tokens da PlayStation podem passar disso.
const CHUNK = 3500, MAX_CHUNKS = 5

export const vaultConfigured = () => (process.env.SESSION_SECRET || '').length >= 32
function key() {
  if (!vaultConfigured()) throw new PlatformError(503, 'A proteção das sessões não está configurada neste site.')
  return createHash('sha256').update(process.env.SESSION_SECRET).digest()
}

function seal(name, data) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(Buffer.from(name))
  const content = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64url')
}
function open(name, value) {
  const secret = key()
  try {
    const bytes = Buffer.from(value, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12), { authTagLength: 16 })
    decipher.setAAD(Buffer.from(name))
    decipher.setAuthTag(bytes.subarray(12, 28))
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'))
  } catch { return null } // adulterado ou cifrado com outro segredo
}

function jar(request) {
  return new Map((request.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map(part => {
    const index = part.indexOf('=')
    return [part.slice(0, index), part.slice(index + 1)]
  }))
}
function cookie(name, value, maxAge, secure) {
  return `${name}=${value}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
}

/** Cada conta local tem os próprios vínculos, cifrados em cookies que o JavaScript da página não lê. */
export const cookieName = (kind, owner) => `sgrbj_${kind}_${createHash('sha256').update(owner).digest('hex').slice(0, 12)}`

export function readSealed(request, name) {
  const cookies = jar(request)
  let value = ''
  for (let index = 0; index < MAX_CHUNKS && cookies.has(`${name}.${index}`); index++) value += cookies.get(`${name}.${index}`)
  const data = value ? open(name, value) : null
  return data && data.until > Date.now() ? data : null
}
export function writeSealed(request, name, data, seconds, secure) {
  const value = seal(name, { ...data, until: Date.now() + seconds * 1000 })
  const parts = value.match(new RegExp(`.{1,${CHUNK}}`, 'g'))
  if (parts.length > MAX_CHUNKS) throw new PlatformError(502, 'A plataforma retornou uma sessão maior que o suportado.')
  return [...parts.map((part, index) => cookie(`${name}.${index}`, part, seconds, secure)), ...clearSealed(request, name, secure, parts.length)]
}
export function clearSealed(request, name, secure, from = 0) {
  const cookies = jar(request)
  return Array.from({ length: MAX_CHUNKS }, (_, index) => index)
    .filter(index => index >= from && cookies.has(`${name}.${index}`)).map(index => cookie(`${name}.${index}`, '', 0, secure))
}
