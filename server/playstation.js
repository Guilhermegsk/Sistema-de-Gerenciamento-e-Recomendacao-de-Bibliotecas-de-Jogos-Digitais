import { badRequest, call, getJson, PlatformError, unavailable } from './http.js'

const AUTH = 'https://ca.account.sony.com/api/authz/v3/oauth'
const API = 'https://m.np.playstation.com'
const GRAPHQL = 'https://web.np.playstation.com/api/graphql/v1/op'
const PURCHASES_HASH = '827a423f6a8ddca4107ac01395af2ec0eafd8396fc7fa204aaf9b7ed2eefa168' // consulta persistida do psn-api
const REDIRECT = 'com.scee.psxandroid.scecompcall://redirect'
const SCOPE = 'psn:mobile.v2.core psn:clientapp'
// Configuração pública usada pela comunidade psn-api; pode ser trocada por variáveis de ambiente.
const clientId = () => process.env.PSN_CLIENT_ID || '09515159-7237-4370-9b40-3806e67c0891'
const clientSecret = () => process.env.PSN_CLIENT_SECRET || 'ucPjka5tntB2KqsP'

/** Troca o código NPSSO da sessão do próprio usuário por tokens. O NPSSO não é guardado. */
export async function authorize(npsso) {
  // Costuma ter 64 caracteres, mas quem decide se é válido é a Sony; aqui só se garante um valor seguro para o cabeçalho.
  if (typeof npsso !== 'string' || !/^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]{20,2048}$/.test(npsso)) {
    throw badRequest('O código NPSSO está incompleto. Copie o valor completo.')
  }
  const response = await call(`${AUTH}/authorize?${new URLSearchParams({
    access_type: 'offline', client_id: clientId(), redirect_uri: REDIRECT, response_type: 'code', scope: SCOPE,
  })}`, { headers: { Cookie: `npsso=${npsso}` } })
  const location = response.headers.get('location') || ''
  const code = location.startsWith(`${REDIRECT}`) ? new URL(location).searchParams.get('code') : null
  if (!code) throw badRequest('A PlayStation não aceitou o código. Entre novamente no site oficial e copie um código novo.')
  const data = await token({ code, redirect_uri: REDIRECT, grant_type: 'authorization_code', token_format: 'jwt' })
  const summary = await getJson(`${API}/api/trophy/v1/users/me/trophySummary`, bearer(data.access_token))
  if (!summary.accountId) throw unavailable('Não foi possível identificar a conta PlayStation.')
  return credential(data, String(summary.accountId))
}

export async function refresh(previous) {
  try {
    const data = await token({ refresh_token: previous.refreshToken || '', grant_type: 'refresh_token', token_format: 'jwt', scope: SCOPE })
    return credential(data, previous.accountId, previous.refreshToken)
  } catch (error) {
    if (error.upstream === 400 || error.upstream === 401) {
      throw new PlatformError(401, 'Sua sessão PlayStation expirou. Conecte a conta novamente.', { expired: true })
    }
    throw error
  }
}

const token = form => getJson(`${AUTH}/token`, {
  method: 'POST', body: new URLSearchParams(form),
  headers: { Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString('base64')}` },
})
function credential(data, accountId, previousRefresh = null) {
  if (!data.access_token || !(data.expires_in > 0)) throw unavailable('Resposta de autenticação PlayStation inválida.')
  return { accountId, accessToken: data.access_token, refreshToken: data.refresh_token || previousRefresh,
    expiresAt: Date.now() + data.expires_in * 1000 }
}
const bearer = (access, headers) => ({ headers: { Authorization: `Bearer ${access}`, 'Accept-Language': 'pt-BR', ...headers } })

/** Reúne jogos comprados, jogados e com troféus, sem repetir o mesmo título em PS4/PS5. */
export async function playStationGames({ accessToken }) {
  const games = new Map(), keyOf = new Map() // identificador da plataforma -> jogo
  const merge = (key, game) => games.set(key, games.has(key) ? join(games.get(key), game) : game)
  for (const game of await trophyGames(accessToken)) {
    const key = titleKey(game.title), current = games.get(key)
    keyOf.set(game.externalId, key)
    // PS4 e PS5 têm listas próprias: vale a de maior progresso.
    games.set(key, !current ? game : ratio(game) > ratio(current) ? join(game, current) : join(current, game))
  }
  const [played, purchased] = await Promise.all([optional(() => playedGames(accessToken)), optional(() => purchasedGames(accessToken))])
  const sets = await trophySets(accessToken, played.filter(game => !games.has(titleKey(game.title))).map(game => game.titleIds[0]))
  for (const game of played) {
    const keys = [...new Set((sets.get(game.titleIds[0]) || []).map(id => keyOf.get(id)).filter(Boolean))]
    // Coletânea com várias listas de troféus: cada lista é um jogo próprio, com os gêneros da coletânea.
    if (keys.length > 1) {
      for (const key of keys) games.set(key, { ...games.get(key), titleIds: [...new Set([...games.get(key).titleIds, ...game.titleIds])] })
    }
    const key = keys.length === 1 ? keys[0] : titleKey(game.title)
    keyOf.set(game.externalId, key)
    merge(key, game)
  }
  for (const game of purchased) merge(keyOf.get(game.externalId) || titleKey(game.title), game)
  return [...games.values()]
}

const ratio = game => game.trophies?.total ? game.trophies.obtained / game.trophies.total : 0
/** O primeiro define identificador e troféus; o título do jogo prevalece sobre o da lista de troféus. */
function join(main, other) {
  return {
    ...main,
    title: !main.titleIds.length && other.titleIds.length ? other.title : main.title,
    hours: main.hours == null ? other.hours : main.hours + (other.hours || 0),
    image: main.image || other.image,
    aliases: [...new Set([...main.aliases, ...other.aliases, other.externalId])].filter(id => id !== main.externalId),
    titleIds: [...new Set([...main.titleIds, ...other.titleIds])],
    trophies: main.trophies || other.trophies,
  }
}

/** Nome do jogo sem o "Troféus do" com que algumas listas são publicadas. */
export function gameTitle(value) {
  const name = value.replace(/^\s*(?:conjunto de )?tro(?:f[ée]us|phies)\s+(?:(?:do|da|dos|das|de|of|for)\s+)?/iu, '')
    .replace(/\s+(?:trophies|trof[ée]us|trophy set)\s*$/iu, '').trim()
  return name || value.trim()
}
export function titleKey(title) {
  const plain = gameTitle(title).replace(/[™®©]/g, '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  return plain.replace(/['’‘]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || title.trim().toLowerCase()
}

/** Complementos da lista de troféus: uma falha aqui não impede a importação. */
async function optional(source) {
  try { return await source() } catch (error) { if (error instanceof PlatformError) return []; throw error }
}
const image = value => /^https?:\/\/\S+$/.test(value || '') ? value : null
const titleGame = (titleId, name, hours, url) => !name?.trim() || !/^[A-Za-z0-9_-]{4,40}$/.test(titleId || '') ? []
  : [{ externalId: `title:${titleId}`, title: name.trim(), hours, appId: null, image: image(url), aliases: [], titleIds: [titleId], trophies: null }]

/** Duração ISO 8601 (PT12H30M5S) em horas. */
export function playedHours(duration) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?)?$/.exec(duration || '')
  if (!match) return null
  const [days, hours, minutes, seconds] = match.slice(1).map(value => Number(value || 0))
  return Math.round((days * 1440 + hours * 60 + minutes + Math.floor(seconds / 60)) / 6) / 10
}

async function trophyGames(access) {
  const games = []
  for (let offset = 0; offset < 5000; offset += 100) {
    const { trophyTitles: titles } = await getJson(`${API}/api/trophy/v1/users/me/trophyTitles?limit=100&offset=${offset}`, bearer(access))
    if (!Array.isArray(titles)) throw unavailable('A PlayStation não disponibilizou a lista de jogos com troféus.')
    for (const title of titles) {
      const service = title.npServiceName || 'trophy'
      if (!title.trophyTitleName?.trim() || !title.npCommunicationId) throw unavailable('A PlayStation retornou um título incompleto.')
      if (!['trophy', 'trophy2'].includes(service)) throw unavailable('Formato de troféus PlayStation desconhecido.')
      const sum = counts => ['bronze', 'silver', 'gold', 'platinum'].reduce((total, grade) => total + (counts?.[grade] || 0), 0)
      const total = sum(title.definedTrophies)
      games.push({ externalId: `${service}:${title.npCommunicationId}`, title: gameTitle(title.trophyTitleName), hours: null, appId: null,
        image: image(title.trophyTitleIconUrl), aliases: [], titleIds: [],
        trophies: { total, obtained: Math.min(sum(title.earnedTrophies), total), platinum: title.earnedTrophies?.platinum > 0 } })
    }
    if (titles.length < 100) return games
  }
  throw badRequest('Importe até 5.000 jogos por sincronização.')
}

async function playedGames(access) {
  const games = []
  for (let offset = 0; offset < 5000; offset += 200) {
    const { titles } = await getJson(`${API}/api/gamelist/v2/users/me/titles?categories=ps4_game,ps5_native_game&limit=200&offset=${offset}`, bearer(access))
    if (!Array.isArray(titles)) throw unavailable('Lista de jogos jogados indisponível.')
    for (const title of titles) games.push(...titleGame(title.titleId, title.name, playedHours(title.playDuration), title.imageUrl))
    if (titles.length < 200) break
  }
  return games
}

async function purchasedGames(access) {
  const games = []
  for (let start = 0; start < 5000;) {
    const query = new URLSearchParams({
      operationName: 'getPurchasedGameList',
      variables: JSON.stringify({ isActive: true, platform: ['ps4', 'ps5'], size: 100, start, sortBy: 'ACTIVE_DATE', sortDirection: 'desc' }),
      extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PURCHASES_HASH } }),
    })
    const reply = await getJson(`${GRAPHQL}?${query}`, bearer(access, { 'Content-Type': 'application/json' }))
    const titles = reply.data?.purchasedTitlesRetrieve?.games
    if (!Array.isArray(titles)) throw unavailable('Lista de compras indisponível.')
    if (!titles.length) break
    for (const title of titles) games.push(...titleGame(title.titleId, title.name, null, title.image?.url))
    start += titles.length
  }
  return games
}

const setId = set => `${set.npServiceName || 'trophy'}:${set.npCommunicationId}`
const trophyTitlesUrl = ids => `${API}/api/trophy/v1/users/me/titles/trophyTitles?npTitleIds=${encodeURIComponent(ids.join(','))}`

/** Listas de troféus de títulos já jogados cujo nome difere do nome da lista (até 5 por consulta). */
async function trophySets(access, titleIds) {
  const result = new Map()
  for (let start = 0; start < titleIds.length; start += 5) {
    let reply
    try { reply = await getJson(trophyTitlesUrl(titleIds.slice(start, start + 5)), bearer(access)) }
    catch (error) { if (error.status === 429) break; continue } // um título desconhecido invalida apenas o próprio grupo
    for (const title of reply.titles || []) result.set(title.npTitleId, (title.trophyTitles || []).map(setId))
  }
  return result
}

export async function playStationAchievements({ accessToken }, externalId) {
  if (/^title:[A-Za-z0-9_-]{4,40}$/.test(externalId)) {
    const reply = await getJson(trophyTitlesUrl([externalId.slice(6)]), bearer(accessToken))
    const set = reply.titles?.[0]?.trophyTitles?.[0]
    if (!set?.npCommunicationId) throw unavailable('Este jogo ainda não possui troféus disponíveis na sua conta.')
    externalId = setId(set)
  }
  if (!/^trophy2?:[A-Za-z0-9_-]+$/.test(externalId)) throw badRequest('Identificador PlayStation inválido.')
  const [service, id] = externalId.split(':')
  const path = `/npCommunicationIds/${id}/trophyGroups/all/trophies`
  const [definitions, earned] = await Promise.all([
    trophies(`${API}/api/trophy/v1${path}`, service, accessToken),
    trophies(`${API}/api/trophy/v1/users/me${path}`, service, accessToken),
  ])
  const byId = new Map(earned.map(item => [item.trophyId, item]))
  return definitions.map(definition => {
    const item = byId.get(definition.trophyId)
    if (!item) throw unavailable('A lista de troféus retornada está incompleta.')
    const obtained = item.earned === true, rarity = Number.parseFloat(item.trophyEarnedRate)
    return { code: String(definition.trophyId), name: definition.trophyName || `Troféu ${definition.trophyId}`,
      type: (definition.trophyType || 'trophy').toUpperCase(), missable: null, rarity: rarity >= 0 && rarity <= 100 ? rarity : null, obtained, obtainedAt: obtained ? item.earnedDateTime || null : null }
  })
}
async function trophies(path, service, access) {
  const result = []
  for (let offset = 0; offset <= 5000; offset += 100) {
    const { trophies: items } = await getJson(`${path}?npServiceName=${service}&limit=100&offset=${offset}`, bearer(access))
    if (!Array.isArray(items)) throw unavailable('Os troféus PlayStation estão indisponíveis.')
    result.push(...items)
    if (items.length < 100) return result
  }
  throw unavailable('A plataforma excedeu o limite de troféus por jogo.')
}
