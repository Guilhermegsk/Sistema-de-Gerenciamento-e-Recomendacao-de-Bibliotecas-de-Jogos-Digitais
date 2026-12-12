import { ApiError, conflict, invalid, missing } from './errors.js'
import { createGame, emptyLibrary, findGame, gameView, importItems, numberIn, parseGenres, parsePlatform, removeGame, setBacklog,
  updateBacklog, updateGame } from './library.js'
import { achievementSource, markMissable, pendingGames, progressView, recordAchievements, recordSummaries } from './progress.js'
import { recommend } from './ranking.js'
import { createBrowserStore } from './store.js'

export { ApiError }

/**
 * Serviços do protótipo. Contas, biblioteca, backlog, recomendações e guias ficam no próprio navegador;
 * /api (funções deste mesmo projeto) é usado somente para falar com a Steam e a PlayStation, inclusive para consultar guias.
 */
export function createApi({ store = createBrowserStore(), fetch: request = (...values) => fetch(...values), onUnauthorized } = {}) {
  let userId = null
  const libraryKey = () => `library:${session()}`, progressKey = () => `progress:${session()}`

  function expired() {
    onUnauthorized?.()
    return new ApiError('Sua sessão expirou. Entre novamente.', 401)
  }
  function session() {
    if (!userId) throw expired()
    return userId
  }
  async function storage(mode, keys, action) {
    try { return await store[mode](keys, action) }
    catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(error?.name === 'QuotaExceededError' ? 'O espaço deste navegador acabou. Libere espaço e tente novamente.'
        : 'Não foi possível acessar os dados deste navegador. Permita o armazenamento para este site e recarregue a página.')
    }
  }
  /** Executa com a biblioteca e o progresso da conta atual. */
  async function run(mode, action, { progress = false } = {}) {
    const keys = [libraryKey(), ...(progress ? [progressKey()] : [])]
    return storage(mode, keys, values => {
      const library = values[keys[0]] ??= emptyLibrary()
      const known = progress ? values[keys[1]] ??= {} : null
      return action(library, known)
    })
  }

  async function remote(path, { body, signal, method = body ? 'POST' : 'GET' } = {}) {
    const timeout = AbortSignal.timeout(70000)
    let response
    try {
      response = await request(`/api/${path}`, {
        method, headers: { 'X-Sgrbj-Account': session(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body && JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
    } catch (error) {
      if (signal?.aborted || error instanceof ApiError) throw error
      throw new ApiError(error.name === 'TimeoutError' ? 'A plataforma demorou para responder. Tente novamente.'
        : 'Não foi possível falar com a integração. Confira sua internet e tente novamente.')
    }
    let data = null
    try { data = await response.json() } catch { /* Falhas da hospedagem podem não trazer JSON. */ }
    if (!response.ok || !data) {
      const error = new ApiError(data?.message || 'A integração com as plataformas está indisponível no momento.', response.ok ? 502 : response.status)
      error.expired = data?.expired === true
      throw error
    }
    return data
  }
  // Uma consulta por vez: a sessão da plataforma pode ser renovada em cada resposta.
  let queue = Promise.resolve()
  function platformRequest(path, options) {
    const result = queue.then(() => { options.signal?.throwIfAborted(); return remote(path, options) })
    queue = result.catch(() => {})
    return result
  }

  const profileView = account => ({ id: account.id, name: account.name, email: account.contactEmail, loginEmail: account.email, ...account.preferences })
  const token = account => ({ id: account.id, name: account.name, email: account.email, accessToken: account.id, tokenType: 'Local', expiresIn: 3600 })
  async function account(mode, action) {
    const id = session()
    return storage(mode, ['accounts'], ({ accounts = [] }) => {
      const current = accounts.find(item => item.id === id)
      if (!current) throw expired()
      return action(current)
    })
  }

  async function findDetails(games, signal) {
    const known = await run('read', library => new Map(library.games.flatMap(game => game.links.map(link => [link.externalId, game.genres.length > 0 && game.rating != null]))))
    const missing = games.filter(game => (game.appId || game.titleIds.length) && !known.get(game.externalId))
      .map(({ externalId, appId, titleIds }) => ({ externalId, appId, titleIds: titleIds.slice(0, 20) }))
    // A loja Steam aceita cerca de 200 consultas a cada 5 minutos. O restante fica para a próxima atualização.
    const items = missing.filter(game => !game.appId || missing.indexOf(game) < 150)
    const details = {}, deadline = Date.now() + 25000
    for (let start = 0; start < items.length && Date.now() < deadline; start += 40) {
      try { Object.assign(details, await remote('catalog', { body: { items: items.slice(start, start + 40) }, signal })) }
      catch (error) { if (signal?.aborted) throw error; break } // gêneros e notas são complementos
    }
    return details
  }

  return {
    setAccessToken(value) { userId = value },
    logout() { userId = null },

    async register({ name, email, password }) {
      const data = { name: readName(name), email: readEmail(email) }
      if (password.length < 8 || password.length > 128) throw invalid('A senha deve ter de 8 a 128 caracteres.')
      const secret = await hashPassword(password)
      return storage('change', ['accounts'], values => {
        const accounts = values.accounts ??= []
        if (accounts.some(item => item.email === data.email)) throw conflict('Já existe uma conta com este e-mail.')
        const created = { id: crypto.randomUUID(), ...data, contactEmail: data.email, secret, createdAt: new Date().toISOString(),
          preferences: { genres: [], platforms: [], maxDuration: null, minRating: null, maxDifficulty: null } }
        accounts.push(created)
        return token(created)
      })
    },
    async login({ email, password }) {
      const found = await storage('read', ['accounts'], ({ accounts = [] }) => accounts.find(item => item.email === email.trim().toLowerCase()))
      const { hash } = await hashPassword(password, found?.secret)
      if (!found || hash !== found.secret.hash) throw new ApiError('E-mail ou senha inválidos. As contas ficam salvas no navegador em que foram criadas.', 401)
      return token(found)
    },
    profile: () => account('read', profileView),
    async saveProfile(values) {
      const optional = (value, ...limits) => value == null ? null : numberIn(value, ...limits)
      const data = {
        name: readName(values.name), contactEmail: readEmail(values.email),
        preferences: {
          genres: parseGenres(values.genres), platforms: [...new Set(values.platforms.map(parsePlatform))],
          maxDuration: optional(values.maxDuration, 'Duração máxima', 0, 10000, { exclusive: true }),
          minRating: optional(values.minRating, 'Avaliação mínima', 0, 10),
          maxDifficulty: optional(values.maxDifficulty, 'Dificuldade máxima', 1, 5, { integer: true }),
        },
      }
      return account('change', current => profileView(Object.assign(current, data)))
    },

    games: () => run('read', library => library.games.map(gameView)),
    game: id => run('read', library => gameView(findGame(library, id))),
    addGame: values => run('change', library => gameView(createGame(library, values))),
    updateGame: (id, values) => run('change', library => gameView(updateGame(library, id, values))),
    removeGame: id => run('change', (library, progress) => { removeGame(library, progress, id); return null }, { progress: true }),
    addBacklog: id => run('change', library => gameView(setBacklog(library, id, true))),
    updateBacklog: (id, values) => run('change', library => gameView(updateBacklog(library, id, values))),
    removeBacklog: id => run('change', library => { setBacklog(library, id, false); return null }),

    platforms: async ({ signal } = {}) => (await remote('status', { signal })).platforms,
    async connections({ signal } = {}) {
      const { connections } = await remote('status', { signal })
      return run('change', library => {
        // Outra conta na mesma plataforma começa sem histórico de atualização.
        library.connections = Object.fromEntries(connections.map(({ platform, accountId }) => {
          const known = library.connections[platform]
          return [platform, known?.accountId === accountId ? known : { accountId, synced: null }]
        }))
        return connections.map(({ platform, accountId }) => ({ platform, accountId, connected: true, verified: true, synced: library.connections[platform].synced }))
      })
    },
    async authorizePlatform(platform) {
      if (platform !== 'Steam') throw invalid('Esta plataforma não oferece login por redirecionamento.')
      return remote('steam/login', { body: {} })
    },
    startPlatformLogin: platform => remote('login', { body: { platform } }),
    platformLogin: (id, { signal } = {}) => remote(`login?id=${encodeURIComponent(id)}`, { signal }),
    cancelPlatformLogin: id => remote(`login?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    connectPlayStation: npsso => platformRequest('playstation/connect', { body: { npsso } }),
    async syncPlatform(platform, { signal } = {}) {
      const startedAt = new Date().toISOString()
      const { accountId, games } = await platformRequest('games', { body: { platform }, signal })
      if (games.length > 5000) throw invalid('A sincronização suporta até 5.000 jogos por solicitação.')
      const details = await findDetails(games, signal)
      signal?.throwIfAborted()
      const items = games.map((game, index) => {
        const { genres, rating } = details[game.externalId] || {}
        return { row: index + 1, source: 'API', externalId: game.externalId, aliases: game.aliases, game: {
          title: game.title.slice(0, 120), platforms: [platform], image: game.image, appId: game.appId, rating: rating ?? null,
          ...(genres?.length ? { genres: parseGenres(genres.slice(0, 20)) } : {}), ...(game.hours == null ? {} : { hours: game.hours }),
        } }
      })
      return run('change', (library, progress) => {
        const report = importItems(library, progress, { filename: platform, type: 'API', total: games.length, items, startedAt })
        library.connections[platform] = { accountId, synced: report.at }
        recordSummaries(library, progress, platform, games, report.accepted)
        return report
      }, { progress: true })
    },
    async unlink(platform) {
      await platformRequest('disconnect', { body: { platform } })
      await run('change', library => { delete library.connections[platform] })
      return null
    },

    async importFile(file) {
      const startedAt = new Date().toISOString()
      const { parseImport } = await import('./importFile.js')
      const parsed = await parseImport(file)
      return run('change', (library, progress) => importItems(library, progress,
        { filename: file.name.slice(-255), type: 'FILE', startedAt, ...parsed }), { progress: true })
    },
    importTemplate: async () => new Blob([(await import('./importFile.js')).TEMPLATE], { type: 'text/csv;charset=utf-8' }),
    imports: () => run('read', library => library.imports),

    async recommendations(criteria) {
      const profile = await account('read', profileView)
      const ranking = await run('read', (library, progress) => {
        const games = library.games.map(gameView)
        return recommend(games, criteria, profile, Object.fromEntries(games.map(({ id }) => [id, progressView(id, progress[id])])))
      }, { progress: true })
      return { id: crypto.randomUUID(), ...ranking, games: ranking.items.map(item => ({ ...item.game, score: item.score, reasons: item.reasons })) }
    },

    achievements: () => run('read', (library, progress) => library.games.map(({ id }) => progressView(id, progress[id])), { progress: true }),
    gameAchievements: id => run('read', (library, progress) => progressView(findGame(library, id).id, progress[id]), { progress: true }),
    syncAchievements,
    /** As plataformas não informam quais conquistas são perdíveis; a classificação é do próprio jogador. */
    setMissable: (id, code, missable) => run('change', (library, progress) => markMissable(findGame(library, id), progress, code, missable), { progress: true }),
    /** Baixa a lista de conquistas de alguns jogos pendentes; cada jogo é gravado separadamente. */
    async syncPendingAchievements({ signal } = {}) {
      const waiting = () => run('read', (library, progress) => pendingGames(library, progress).map(({ id }) => ({ id, platform: progress[id].platform })), { progress: true })
      const updated = []
      let waitSeconds = 1
      for (const { id, platform } of (await waiting()).slice(0, 4)) {
        try {
          updated.push(await syncAchievements(id, signal))
          // A PlayStation aceita cerca de 300 consultas a cada 15 minutos, e cada jogo usa duas.
          if (platform === 'PlayStation') waitSeconds = 24
        } catch (error) {
          if (signal?.aborted || error.expired) throw error
          if (error.status === 429) { waitSeconds = 300; break }
          if (!error.status) { waitSeconds = 60; break }
          await run('change', (library, progress) => { if (progress[id]) progress[id].triedAt = Date.now() }, { progress: true })
        }
      }
      return { updated, remaining: (await waiting()).length, waitSeconds }
    },

    guides: id => run('read', library => {
      const game = findGame(library, id)
      const items = library.guides.filter(guide => guide.gameId === id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return { available: items.length > 0, items, communityUrl: game.appId ? `https://steamcommunity.com/app/${game.appId}/guides/` : null,
        message: items.length ? null : 'Nenhum guia específico foi cadastrado para este jogo.' }
    }),
    /** Guias da comunidade Steam; jogos sem App ID são procurados pelo título. */
    searchGuides: ({ appId, title, search, language = 'pt' }, { signal } = {}) => remote(`guides?${new URLSearchParams({
      title, language, ...(appId ? { appId } : {}), ...(search ? { search } : {}) })}`, { signal }),
    readGuide: (id, { signal } = {}) => remote(`guides?id=${encodeURIComponent(id)}`, { signal }),
    /** Ficha da platina (dificuldade, tempo, perdíveis) em um site de guias. */
    roadmap: (title, { signal } = {}) => remote(`roadmap?${new URLSearchParams({ title })}`, { signal }),
    async addGuide(id, { title, url, source }) {
      if (!title.trim() || !source.trim() || title.length > 200 || source.length > 200) throw invalid('Informe o título e a fonte do guia, com até 200 caracteres.')
      let target = null
      try { target = new URL(url) } catch { /* tratado abaixo */ }
      if (!target || !['http:', 'https:'].includes(target.protocol) || target.username || target.password || url.length > 2048) throw invalid('Informe uma URL HTTP ou HTTPS válida.')
      return run('change', library => {
        const guide = { id: crypto.randomUUID(), gameId: findGame(library, id).id, title: title.trim(), url: target.href, source: source.trim(), updatedAt: new Date().toISOString() }
        library.guides.push(guide)
        return guide
      })
    },
    removeGuide: id => run('change', library => {
      if (!library.guides.some(guide => guide.id === id)) throw missing('Guia não localizado.')
      library.guides = library.guides.filter(guide => guide.id !== id)
      return null
    }),
  }

  async function syncAchievements(id, signal) {
    const source = await run('read', (library, progress) => achievementSource(findGame(library, id), progress[id], library.connections), { progress: true })
    if (!source) throw invalid('Conecte a conta da plataforma deste jogo e importe sua biblioteca para consultar as conquistas.')
    const { items } = await platformRequest('achievements', { body: { platform: source.platform, externalId: source.externalId }, signal })
    return run('change', (library, progress) => recordAchievements(findGame(library, id), progress, source.platform, items), { progress: true })
  }
}

function readName(value) {
  const name = String(value ?? '').trim()
  if (name.length < 2 || name.length > 80) throw invalid('Informe um nome com 2 a 80 caracteres.')
  return name
}
function readEmail(value) {
  const email = String(value ?? '').trim().toLowerCase()
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+$/.test(email)) throw invalid('Informe um e-mail válido.')
  return email
}
const encode = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
async function hashPassword(password, { salt = encode(crypto.getRandomValues(new Uint8Array(16))), iterations = 310000 } = {}) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const hash = encode(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations }, key, 256))
  return { salt, iterations, hash }
}

export const api = createApi({ onUnauthorized: () => window.dispatchEvent(new Event('sgrbj:unauthorized')) })
