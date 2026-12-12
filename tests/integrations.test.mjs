import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { ORIGIN, signedClient } from './client.mjs'
import { calls, NPSSO, platformFetch, state, STEAM_ID, steamReturn } from './platforms.mjs'
import { gameTitle, playedHours, titleKey } from '../server/playstation.js'

globalThis.fetch = platformFetch
beforeEach(() => { calls.length = 0; Object.assign(state, { expiresIn: 3600, refreshStatus: 200, limited: false, refreshes: 0, steamGames: null }) })
async function connectSteam({ api, fetch }) {
  const { authorizationUrl } = await api.authorizePlatform('Steam')
  return fetch(steamReturn(authorizationUrl))
}

test('Steam: login oficial, biblioteca, gêneros, notas e conquistas', async () => {
  const client = await signedClient(), { api } = client
  const response = await connectSteam(client)
  assert.equal(response.status, 303); assert.equal(response.headers.get('location'), `${ORIGIN}/#/plataformas`)
  assert.deepEqual(await api.connections(), [{ platform: 'Steam', accountId: STEAM_ID, connected: true, verified: true, synced: null }])
  await api.addGame({ title: 'hades', platforms: ['Manual'], favorite: true, status: 'Jogando', rating: 7 })
  const report = await api.syncPlatform('Steam')
  assert.deepEqual([report.total, report.added, report.updated, report.rejected.length], [3, 2, 1, 0])
  const games = Object.fromEntries((await api.games()).map(game => [game.title, game]))
  assert.deepEqual([games['Portal 2'].hours, games['Portal 2'].status, games['Portal 2'].genres, games['Portal 2'].rating], [10, 'Abandonado', ['Ação'], 9.5])
  assert.deepEqual([games.hades.status, games.hades.favorite, games.hades.rating, games.hades.platforms], ['Jogando', true, 7, ['Manual', 'Steam']])
  const batch = await api.syncPendingAchievements()
  assert.equal(batch.remaining, 0); assert.equal(batch.updated.length, 2)
  const progress = await api.gameAchievements(games['Portal 2'].id)
  assert.deepEqual([progress.achievements, progress.totalAchievements, progress.remaining, progress.percentage], [1, 2, 1, 50])
  assert.deepEqual(progress.items.map(item => item.rarity), [74.8, 3.2])
  assert.equal((await api.gameAchievements(games.Celeste.id)).totalAchievements, 0)
  await api.setMissable(games['Portal 2'].id, 'A2', true)
  assert.equal((await api.syncAchievements(games['Portal 2'].id)).items[1].missable, true)
  assert.equal((await api.recommendations({ focus: 'progress' })).games[0].title, 'Portal 2')
  const again = await api.syncPlatform('Steam')
  assert.deepEqual([again.added, again.updated], [0, 3])
  await api.unlink('Steam')
  assert.deepEqual(await api.connections(), []); assert.equal((await api.games()).length, 3)
  await assert.rejects(api.syncPlatform('Steam'), { status: 401 })
})

test('Steam: estado inválido, reutilizado ou resposta alterada não conecta a conta', async () => {
  const client = await signedClient(), { api, fetch } = client
  const url = steamReturn((await api.authorizePlatform('Steam')).authorizationUrl)
  await fetch(url.replace(/state=[^&]+/, `state=${'a'.repeat(43)}`))
  assert.deepEqual(await api.connections(), [])
  await fetch(url.replace('openid.signed=signed%2Cop_endpoint', 'openid.signed=signed'))
  assert.deepEqual(await api.connections(), [])
  await fetch(url) // o estado já foi consumido pela tentativa anterior
  assert.deepEqual(await api.connections(), [])
})

test('Steam: biblioteca privada preserva os dados e orienta o usuário', async () => {
  const client = await signedClient()
  await connectSteam(client)
  state.steamGames = undefined
  const original = globalThis.fetch
  globalThis.fetch = async (url, options) => String(url).includes('GetOwnedGames') ? Response.json({ response: {} }) : original(url, options)
  try { await assert.rejects(client.api.syncPlatform('Steam'), /privada/) } finally { globalThis.fetch = original }
  assert.deepEqual(await client.api.games(), [])
})

test('PlayStation: NPSSO, jogos unificados, troféus e platina', async () => {
  const { api, cookies } = await signedClient()
  await assert.rejects(api.connectPlayStation('curto'), { status: 400 })
  await assert.rejects(api.connectPlayStation('x'.repeat(64)), /não aceitou/)
  await api.connectPlayStation(NPSSO)
  assert.ok([...cookies].every(([name, value]) => name.length + value.length < 4000 && !value.includes('TTTTTTTT')))
  const report = await api.syncPlatform('PlayStation')
  assert.deepEqual(report.accepted.map(item => item.title).sort(), ['Bloodborne', 'God of War', 'Persona 5', 'Returnal'])
  const games = Object.fromEntries((await api.games()).map(game => [game.title, game]))
  assert.deepEqual([games.Bloodborne.hours, games.Bloodborne.status, games.Bloodborne.genres, games.Bloodborne.rating], [45.5, 'Concluído', ['RPG', 'Terror'], 9.2])
  assert.equal(games['God of War'].externalIds.PlayStation, 'trophy2:NPWR3') // a lista de maior progresso
  const progress = await api.gameAchievements(games.Bloodborne.id)
  assert.deepEqual([progress.platinum, progress.complete, progress.percentage, progress.items.length], [true, true, 100, 0])
  const detailed = await api.syncAchievements(games.Bloodborne.id)
  assert.deepEqual([detailed.platinum, detailed.achievements, detailed.remaining, detailed.items[0].type], [true, 2, 1, 'PLATINUM'])
  assert.deepEqual(detailed.items.map(item => item.rarity), [4.5, null, null])
})

test('PlayStation: renova a sessão, mantém a renovação em caso de limite e desconecta quando expira', async () => {
  const { api } = await signedClient()
  state.expiresIn = 30
  await api.connectPlayStation(NPSSO)
  state.expiresIn = 3600; state.limited = true
  await assert.rejects(api.syncPlatform('PlayStation'), { status: 429 })
  state.limited = false
  await api.syncPlatform('PlayStation')
  assert.equal(state.refreshes, 1)
  state.expiresIn = 30
  await api.connectPlayStation(NPSSO)
  state.refreshStatus = 400
  await assert.rejects(api.syncPlatform('PlayStation'), /expirou/)
  assert.deepEqual(await api.connections(), [])
})

test('vínculos são separados por conta, protegidos e limitados ao próprio site', async () => {
  const client = await signedClient(), { api, fetch, cookies, session } = client
  await connectSteam(client)
  const other = await api.register({ name: 'Beto', email: 'beto@example.com', password: 'senha-de-teste' })
  api.setAccessToken(other.accessToken)
  assert.deepEqual(await api.connections(), [])
  const headers = { 'X-Sgrbj-Account': session.id }
  assert.equal((await fetch('/api/games', { method: 'POST', headers, origin: 'https://outro.test', body: '{"platform":"Steam"}' })).status, 403)
  assert.equal((await fetch('/api/games', { method: 'POST', headers, body: '{"platform":"constructor"}' })).status, 400)
  const [name, value] = [...cookies][0]
  cookies.set(name, value.slice(0, -2) + (value.endsWith('AA') ? 'BB' : 'AA'))
  api.setAccessToken(session.accessToken)
  assert.deepEqual(await api.connections(), [])
})

test('sem variáveis de ambiente, informa que a conexão está indisponível', async () => {
  const { api } = await signedClient(), { STEAM_API_KEY, SESSION_SECRET } = process.env
  try {
    delete process.env.STEAM_API_KEY
    assert.deepEqual((await api.platforms()).map(item => item.loginAvailable), [false, true, false, false])
    process.env.SESSION_SECRET = 'curto'
    assert.deepEqual((await api.platforms()).map(item => item.loginAvailable), [false, false, false, false])
    await assert.rejects(api.connectPlayStation(NPSSO), { status: 503 })
  } finally { Object.assign(process.env, { STEAM_API_KEY, SESSION_SECRET }) }
})

test('nomes e durações da PlayStation', () => {
  assert.equal(gameTitle('Conjunto de troféus de Astro Bot'), 'Astro Bot')
  assert.equal(titleKey('Marvel’s Spider-Man™'), titleKey("MARVEL'S SPIDER MAN"))
  assert.deepEqual([playedHours('PT1H30M'), playedHours('P1DT2H'), playedHours('PT59S'), playedHours('x'), playedHours('')], [1.5, 26, 0, null, null])
})
