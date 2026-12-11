import { badRequest, call, getJson, PlatformError, unavailable } from './http.js'

const OPENID = 'https://steamcommunity.com/openid/login'
const OPENID_NS = 'http://specs.openid.net/auth/2.0'
const API = 'https://api.steampowered.com'

export const steamConfigured = () => Boolean(process.env.STEAM_API_KEY)

export function loginUrl(returnTo, realm) {
  return `${OPENID}?${new URLSearchParams({
    'openid.ns': OPENID_NS, 'openid.mode': 'checkid_setup', 'openid.return_to': returnTo, 'openid.realm': realm,
    'openid.identity': `${OPENID_NS}/identifier_select`, 'openid.claimed_id': `${OPENID_NS}/identifier_select`,
  })}`
}

/** Confere a resposta do OpenID e a assinatura junto à Steam; devolve o SteamID64. */
export async function verifyLogin(query, returnTo) {
  if (query.get('openid.mode') !== 'id_res' || query.get('openid.ns') !== OPENID_NS) {
    throw badRequest('A autenticação Steam foi cancelada ou retornou uma resposta inválida.')
  }
  const claimed = query.get('openid.claimed_id') || ''
  if (query.get('openid.return_to') !== returnTo || query.get('openid.op_endpoint') !== OPENID
    || claimed !== query.get('openid.identity') || !/^https:\/\/steamcommunity\.com\/openid\/id\/[0-9]{17}$/.test(claimed)) {
    throw badRequest('A resposta Steam não corresponde a esta autorização.')
  }
  const signed = new Set((query.get('openid.signed') || '').split(','))
  if (!['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle'].every(field => signed.has(field))) {
    throw badRequest('A resposta Steam não assinou todos os campos obrigatórios.')
  }
  const form = new URLSearchParams([...query].filter(([name]) => name.startsWith('openid.') && name !== 'openid.mode'))
  form.set('openid.mode', 'check_authentication')
  const response = await call(OPENID, { method: 'POST', body: form })
  const reply = response.ok ? await response.text() : ''
  if (!reply.split('\n').some(line => line.trim() === 'is_valid:true')) throw badRequest('A Steam recusou a assinatura da autorização.')
  return claimed.slice(claimed.lastIndexOf('/') + 1)
}

/** Cookie steamLoginSecure: "SteamID||token". A assinatura do token é conferida pela própria Steam na consulta da biblioteca. */
export function steamSession(cookie) {
  try {
    const [accountId, accessToken] = decodeURIComponent(cookie).split('||')
    const { sub, exp } = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8'))
    if (/^[0-9]{17}$/.test(accountId) && accountId === sub && exp * 1000 > Date.now()) return { accountId, accessToken, expiresAt: exp * 1000 }
  } catch { /* tratado abaixo */ }
  throw unavailable('A Steam não retornou uma sessão válida. Entre novamente.')
}

/** Com a sessão do próprio usuário não é necessária uma chave, e a biblioteca pode ser privada. */
async function request({ accessToken }, path, parameters) {
  if (!accessToken && !steamConfigured()) throw new PlatformError(503, 'A integração com a Steam não está configurada neste site.')
  const access = accessToken ? { access_token: accessToken } : { key: process.env.STEAM_API_KEY }
  return getJson(`${API}${path}?${new URLSearchParams({ ...access, format: 'json', l: 'brazilian', language: 'brazilian', ...parameters })}`)
}

export async function steamGames(account) {
  const { response = {} } = await request(account, '/IPlayerService/GetOwnedGames/v0001/',
    { steamid: account.accountId, include_appinfo: 'true', include_played_free_games: 'true' })
  if (response.game_count == null) {
    throw unavailable('Biblioteca Steam privada ou indisponível. Nas configurações de privacidade da Steam, deixe os “Detalhes dos jogos” como públicos e tente novamente.')
  }
  const games = (response.games || []).map(game => {
    if (!game.appid || !game.name?.trim()) throw unavailable('A Steam retornou um jogo sem identificador ou título.')
    return { externalId: String(game.appid), title: game.name.trim(), hours: (game.playtime_forever || 0) / 60, appId: game.appid,
      image: null, aliases: [], titleIds: [], trophies: null }
  })
  if (games.length !== response.game_count) throw unavailable('A Steam retornou uma biblioteca incompleta.')
  return games
}

/** Porcentagem de jogadores com cada conquista. Dado público e complementar: uma falha não impede a sincronização. */
async function globalRarity(appId) {
  try {
    const { achievementpercentages: data } = await getJson(`${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appId}`)
    return new Map((data?.achievements || []).map(item => [item.name, Number(item.percent)]).filter(([, percent]) => percent >= 0 && percent <= 100))
  } catch (error) { if (error instanceof PlatformError) return new Map(); throw error }
}

export async function steamAchievements(account, externalId) {
  if (!/^[0-9]{1,10}$/.test(externalId)) throw badRequest('Identificador Steam inválido.')
  let definitions
  if (steamConfigured()) {
    const { game } = await request({}, '/ISteamUserStats/GetSchemaForGame/v2/', { appid: externalId })
    definitions = game && (game.availableGameStats?.achievements || [])
  } else {
    const { response } = await request(account, '/IPlayerService/GetGameAchievements/v1/', { appid: externalId })
    definitions = response && (response.achievements || []).map(item => ({ name: item.internal_name, displayName: item.localized_name }))
  }
  if (!definitions) throw unavailable('A Steam não disponibilizou o catálogo de conquistas.')
  if (!definitions.length) return []
  let player
  try { player = (await request(account, '/ISteamUserStats/GetPlayerAchievements/v1/', { steamid: account.accountId, appid: externalId })).playerstats }
  catch (error) { if (error.upstream !== 403 && error.upstream !== 400) throw error }
  if (!player?.success || !Array.isArray(player.achievements)) {
    throw unavailable('O progresso da Steam está privado ou indisponível. A última sincronização foi preservada.')
  }
  const rarity = await globalRarity(externalId)
  const byCode = new Map(player.achievements.map(item => [item.apiname, item]))
  return definitions.map(({ name: code, displayName }) => {
    const item = byCode.get(code)
    if (!code || !item) throw unavailable('A Steam retornou conquistas incompletas. Os dados anteriores foram preservados.')
    const obtained = item.achieved === 1
    // A Steam não classifica conquistas perdíveis.
    return { code, name: displayName || code, type: 'ACHIEVEMENT', missable: null, rarity: rarity.get(code) ?? null, obtained,
      obtainedAt: obtained && item.unlocktime > 0 ? new Date(item.unlocktime * 1000).toISOString() : null }
  })
}
