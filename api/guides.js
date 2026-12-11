import { findGuides, readGuide } from '../server/guides.js'
import { badRequest, endpoint, json, owner } from '../server/http.js'

/** Com "id", o conteúdo de um guia; sem ele, os guias encontrados para o jogo. Não exige plataforma conectada. */
export const GET = endpoint(async request => {
  owner(request)
  const query = new URL(request.url).searchParams
  const id = query.get('id')
  if (id != null) {
    if (!/^[0-9]{1,20}$/.test(id)) throw badRequest('Guia inválido.')
    return json(await readGuide(id))
  }
  const appId = query.get('appId'), title = query.get('title')?.trim() || '', search = query.get('search')?.trim() || ''
  if (appId != null && !/^[1-9][0-9]{0,9}$/.test(appId) || !appId && !title || title.length > 120 || search.length > 100) throw badRequest('Consulta de guias inválida.')
  return json(await findGuides({ appId: appId && Number(appId), title, search, portuguese: query.get('language') === 'pt' }))
})
