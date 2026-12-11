import { badRequest, endpoint, json, owner } from '../server/http.js'
import { findRoadmap } from '../server/roadmap.js'

export const GET = endpoint(async request => {
  owner(request)
  const title = new URL(request.url).searchParams.get('title')?.trim()
  if (!title || title.length > 120) throw badRequest('Informe o nome do jogo.')
  return json(await findRoadmap(title))
})
