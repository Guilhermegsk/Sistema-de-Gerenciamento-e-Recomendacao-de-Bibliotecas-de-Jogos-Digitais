import { GENRES, normalize, PLATFORMS, PRIORITIES, STATUSES } from '../data/games.js'
import { conflict, invalid, missing } from './errors.js'

/** Regras da biblioteca, do backlog e das importações sobre os dados de uma conta. */
export const emptyLibrary = () => ({ games: [], guides: [], imports: [], connections: {} })

function oneOf(options, label) {
  return value => {
    const found = options.find(option => normalize(option) === normalize(value))
    if (!found) throw invalid(`${label} inválid${label === 'Status' ? 'o' : 'a'}.`)
    return found
  }
}
export const parsePlatform = oneOf(PLATFORMS, 'Plataforma')
export const parseStatus = oneOf(STATUSES, 'Status')
export const parsePriority = oneOf(PRIORITIES, 'Prioridade')

export function parseGenres(values) {
  if (!Array.isArray(values) || values.length > 20) throw invalid('Informe até 20 gêneros.')
  const genres = new Map()
  for (const value of values) {
    const name = String(value ?? '').trim()
    if (!name || name.length > 80) throw invalid('Cada gênero deve ter de 1 a 80 caracteres.')
    genres.set(normalize(name), GENRES.find(genre => normalize(genre) === normalize(name)) || name)
  }
  return [...genres.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}
export function numberIn(value, label, min, max, { exclusive = false, integer = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value > max || (exclusive ? value <= min : value < min) || integer && !Number.isInteger(value)) {
    throw invalid(`${label}: informe um número ${exclusive ? `maior que ${min} e até` : `de ${min} a`} ${max.toLocaleString('pt-BR')}.`)
  }
  return value
}
function text(value, label, max) {
  if (String(value).length > max) throw invalid(`${label}: use até ${max} caracteres.`)
  return String(value)
}
const optional = (value, parse) => value == null ? null : parse(value)

const readers = {
  title(value) {
    const title = text(value ?? '', 'Título', 120).trim()
    if (!title) throw invalid('Informe o título.')
    return title
  },
  genres: value => parseGenres(value ?? []),
  platforms(value) {
    if (!Array.isArray(value) || !value.length) throw invalid('Informe ao menos uma plataforma.')
    return [...new Set(value.map(parsePlatform))]
  },
  status: parseStatus,
  priority: parsePriority,
  hours: value => numberIn(value, 'Horas jogadas', 0, 100000),
  duration: value => optional(value, item => numberIn(item, 'Duração', 0, 10000, { exclusive: true })),
  rating: value => optional(value, item => numberIn(item, 'Avaliação', 0, 10)),
  difficulty: value => optional(value, item => numberIn(item, 'Dificuldade', 1, 5, { integer: true })),
  backlog: Boolean,
  favorite: Boolean,
  description: value => optional(value, item => text(item, 'Descrição', 5000)),
  developer: value => optional(value, item => text(item, 'Desenvolvedora', 200)),
  color(value) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) throw invalid('Cor inválida.')
    return value
  },
  image: value => optional(value, item => {
    if (!/^https?:\/\/\S+$/.test(item)) throw invalid('Informe uma URL HTTP ou HTTPS para a imagem.')
    return text(item, 'Imagem', 2048)
  }),
  appId: value => optional(value, item => numberIn(item, 'Identificador Steam', 1, Number.MAX_SAFE_INTEGER, { integer: true })),
}
const requiredValues = ['hours', 'status', 'priority', 'color', 'backlog', 'favorite']
/** Valida somente os campos enviados. null em campo obrigatório significa "não alterar". */
export function readGame(data) {
  return Object.fromEntries(Object.entries(readers)
    .filter(([key]) => data[key] !== undefined && !(data[key] === null && requiredValues.includes(key)))
    .map(([key, read]) => [key, read(data[key])]))
}

export function gameView(entry) {
  return {
    id: entry.id, gameId: entry.id, title: entry.title, genres: entry.genres, platforms: entry.links.map(link => link.platform),
    status: entry.status, hours: entry.hours, duration: entry.duration, rating: entry.rating, difficulty: entry.difficulty,
    priority: entry.priority, backlog: entry.backlog, favorite: entry.favorite, description: entry.description, developer: entry.developer,
    color: entry.color, image: entry.image, appId: entry.appId, source: entry.links.map(link => link.source).sort()[0] || 'MANUAL',
    externalIds: Object.fromEntries(entry.links.filter(link => link.externalId).map(link => [link.platform, link.externalId])),
  }
}

export function findGame(library, id) {
  const entry = library.games.find(game => game.id === id)
  if (!entry) throw missing('Jogo não localizado na sua biblioteca.')
  return entry
}
// key é o título normalizado, guardado para que importações grandes não o recalculem a cada comparação.
function byTitle(library, title) {
  const key = normalize(title)
  return library.games.find(game => game.key === key)
}

/** Jogo com horas jogadas não é "Não iniciado". Vira "Concluído" se a plataforma confirmar a platina ou os 100%. */
function markAbandoned(entry) {
  if (entry.hours > 0 && entry.status === 'Não iniciado') entry.status = 'Abandonado'
}
const automatic = entry => ['Não iniciado', 'Abandonado'].includes(entry.status)
export function markCompleted(entry) { if (automatic(entry)) entry.status = 'Concluído' }

function insert(library, { platforms, ...data }, source, externalId = null) {
  const entry = {
    id: crypto.randomUUID(), title: '', genres: [], status: 'Não iniciado', hours: 0, duration: null, rating: null, difficulty: null,
    priority: 'Média', backlog: true, favorite: false, description: null, developer: null, color: '#94ba84', image: null, appId: null,
    ...data, key: normalize(data.title), links: platforms.map(platform => ({ platform, source, externalId })),
  }
  markAbandoned(entry)
  library.games.push(entry)
  return entry
}

export function createGame(library, values) {
  const data = readGame({ title: null, platforms: null, ...values })
  if (byTitle(library, data.title)) throw conflict('Este jogo já está na sua biblioteca.')
  return insert(library, data, 'MANUAL')
}

export function updateGame(library, id, values) {
  const entry = findGame(library, id)
  const { platforms, ...data } = readGame(values)
  if (data.title) {
    const other = byTitle(library, data.title)
    if (other && other !== entry) throw conflict('Este título já está na sua biblioteca.')
  }
  Object.assign(entry, data, data.title && { key: normalize(data.title) })
  if (platforms) {
    entry.links = platforms.map(platform => entry.links.find(link => link.platform === platform) || { platform, source: 'MANUAL', externalId: null })
  }
  markAbandoned(entry)
  return entry
}

export function removeGame(library, progress, id) {
  const entry = findGame(library, id)
  library.games = library.games.filter(game => game !== entry)
  library.guides = library.guides.filter(guide => guide.gameId !== id)
  delete progress[id]
}

export function setBacklog(library, id, active) {
  const entry = findGame(library, id)
  if (active && entry.backlog) throw conflict('O jogo já está no backlog.')
  if (!active && !entry.backlog) throw missing('O jogo não está no backlog.')
  entry.backlog = active
  return entry
}
export function updateBacklog(library, id, { status, priority }) {
  const entry = findGame(library, id)
  if (!entry.backlog) throw missing('O jogo não está no backlog.')
  if (status == null && priority == null) throw invalid('Informe status ou prioridade.')
  Object.assign(entry, readGame({ status, priority }))
  markAbandoned(entry)
  return entry
}

/** Importa uma linha. Sincronizar nunca altera status, prioridade, favorito ou backlog definidos pelo jogador. */
export function importOne(library, progress, item) {
  const { platforms, ...data } = item.game
  const fromPlatform = item.source === 'API'
  const existing = fromPlatform && library.games.find(game => game.links.some(link => link.platform === platforms[0] && link.externalId === item.externalId))
    || byTitle(library, data.title)
  if (!existing) {
    const entry = insert(library, item.game, item.source, item.externalId)
    mergeDuplicates(library, progress, entry, item)
    return { row: item.row, id: entry.id, title: entry.title, updated: false }
  }
  if (!fromPlatform) throw conflict('Jogo já cadastrado.')
  const link = existing.links.find(current => current.platform === platforms[0])
  if (link) Object.assign(link, { source: 'API', externalId: item.externalId })
  else existing.links.push({ platform: platforms[0], source: 'API', externalId: item.externalId })
  if (data.hours != null) existing.hours = data.hours
  if (!existing.genres.length && data.genres) existing.genres = data.genres
  existing.rating ??= data.rating ?? null
  existing.image ??= data.image ?? null
  existing.appId = data.appId ?? existing.appId
  markAbandoned(existing)
  mergeDuplicates(library, progress, existing, item)
  return { row: item.row, id: existing.id, title: existing.title, updated: true }
}

/** Une jogos importados antes como registros separados (PS4/PS5, lista de troféus), mantendo o que o jogador informou em cada um. */
function mergeDuplicates(library, progress, entry, item) {
  for (const alias of item.aliases || []) {
    const duplicate = library.games.find(game => game !== entry && game.links.length === 1 && game.links[0].source === 'API'
      && game.links[0].platform === item.game.platforms[0] && game.links[0].externalId === alias)
    if (!duplicate) continue
    entry.favorite ||= duplicate.favorite
    if (item.game.hours == null) entry.hours = Math.max(entry.hours, duplicate.hours)
    if (automatic(entry) && duplicate.status !== 'Não iniciado') entry.status = duplicate.status
    if (entry.priority === 'Média') entry.priority = duplicate.priority
    entry.backlog &&= duplicate.backlog
    if (!entry.genres.length) entry.genres = duplicate.genres
    for (const key of ['duration', 'rating', 'difficulty', 'description', 'developer', 'image']) entry[key] ??= duplicate[key]
    markAbandoned(entry)
    library.guides.forEach(guide => { if (guide.gameId === duplicate.id) guide.gameId = entry.id })
    library.games = library.games.filter(game => game !== duplicate)
    delete progress[duplicate.id]
  }
}

/** Processa todas as linhas e guarda o resultado no histórico das últimas 20 importações. */
export function importItems(library, progress, { filename, type, total, items, rejected = [], startedAt }) {
  const accepted = [], refused = [...rejected]
  for (const item of items) {
    try { accepted.push(importOne(library, progress, item)) }
    catch (error) { refused.push({ row: item.row, title: item.game.title, reason: error.message }) }
  }
  const updated = accepted.filter(item => item.updated).length
  return record(library, { filename, type, status: 'COMPLETED', startedAt, total, added: accepted.length - updated, updated,
    accepted, rejected: refused.sort((a, b) => a.row - b.row), error: null })
}
export function record(library, report) {
  const saved = { id: crypto.randomUUID(), at: new Date().toISOString(), ...report }
  library.imports = [saved, ...library.imports].slice(0, 20)
  return saved
}
