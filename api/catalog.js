import { connections } from '../server/accounts.js'
import { findDetails } from '../server/catalog.js'
import { badRequest, body, endpoint, json, PlatformError } from '../server/http.js'

const valid = item => item && typeof item.externalId === 'string' && item.externalId.length <= 120
  && (item.appId == null || Number.isSafeInteger(item.appId) && item.appId > 0)
  && Array.isArray(item.titleIds) && item.titleIds.length <= 20 && item.titleIds.every(id => /^[A-Za-z0-9_-]{4,40}$/.test(id))

export const POST = endpoint(async request => {
  if (!connections(request).length) throw new PlatformError(401, 'Conecte uma plataforma para consultar o catálogo.')
  const { items } = await body(request)
  if (!Array.isArray(items) || items.length > 50 || !items.every(valid)) throw badRequest('Consulta de catálogo inválida.')
  return json(await findDetails(items))
})
