import { normalize } from '../data/games.js'
import { invalid } from './errors.js'
import { numberIn, parsePlatform, parseStatus } from './library.js'

/**
 * Compatibilidade de 0 a 100: média ponderada de gênero, nota, prioridade, favorito, plataforma e do objetivo escolhido.
 * Um dado desconhecido vale metade do critério: o jogo continua participando, sem vantagem nem punição.
 */
const GENRE = 40, RATING = 30, PRIORITY = 10, FAVORITE = 10, PLATFORM = 5, FOCUS = 60, UNKNOWN = 0.5
// As lojas listam estes itens junto com os jogos.
const NOT_A_GAME = /\b(demo|beta|trilha sonora|soundtrack)\b/

export function readCriteria(values) {
  const data = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '' && value != null))
  const number = (key, label, min, max, options) => data[key] == null ? null : numberIn(Number(data[key]), label, min, max, options)
  const focus = data.focus || 'balanced'
  if (!['balanced', 'short', 'progress', 'resume'].includes(focus)) throw invalid('Objetivo de recomendação inválido.')
  const status = data.status ? parseStatus(data.status) : null
  if (status === 'Concluído') throw invalid('Jogos concluídos não participam das recomendações.')
  return {
    k: number('k', 'Quantidade de jogos', 1, 20, { integer: true }) ?? 4, focus, status,
    genre: data.genre || null, platform: data.platform ? parsePlatform(data.platform) : null,
    maxDuration: number('maxDuration', 'Duração máxima', 0, 10000, { exclusive: true }),
    minRating: number('minRating', 'Avaliação mínima', 0, 10),
    maxDifficulty: number('maxDifficulty', 'Dificuldade máxima', 1, 5, { integer: true }),
    exclude: new Set(data.exclude || []),
  }
}

export function recommend(games, values, profile, progress) {
  const criteria = readCriteria(values), { focus } = criteria
  const candidates = games.filter(game => game.status !== 'Concluído' && !NOT_A_GAME.test(normalize(game.title)) && suits(game, criteria, progress[game.id]))
  const matching = candidates.filter(game => matches(game, criteria, profile))
  const fresh = matching.filter(game => !criteria.exclude.has(game.id))
  const taste = createTaste(games, profile)
  const items = fresh.map(game => score(game, criteria, profile, taste, progress[game.id]))
    .sort((a, b) => b.exact - a.exact || compare(normalize(a.game.title), normalize(b.game.title)) || compare(a.game.id, b.game.id))
    .slice(0, criteria.k).map(({ game, exact, reasons }, index) => ({ position: index + 1, game, score: Math.round(exact), reasons }))
  const status = items.length ? 'READY' : !games.length ? 'EMPTY_LIBRARY' : !candidates.length && focus !== 'balanced' ? 'MISSING_METADATA' : 'NO_MATCHES'
  const messages = {
    READY: null,
    EMPTY_LIBRARY: 'Adicione jogos à biblioteca para receber recomendações.',
    MISSING_METADATA: {
      resume: 'Nenhum jogo com horas jogadas está em aberto.',
      progress: 'Nenhum jogo em aberto tem conquistas obtidas. Importe sua conta em Plataformas para atualizar o progresso.',
      short: 'Nenhum jogo em aberto tem duração informada. Ela pode ser preenchida em Editar informações.',
    }[focus],
    NO_MATCHES: matching.length ? 'Você já viu todas as sugestões para esta escolha.'
      : 'Nenhum jogo em aberto atende a estes filtros. Jogos sem a informação filtrada (nota, duração ou dificuldade) ficam de fora.',
  }
  return { status, message: messages[status], items }
}
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

/** Quais jogos fazem sentido para o objetivo escolhido. */
function suits(game, { focus, status }, progress) {
  if (status && status !== game.status) return false
  const dropped = game.status === 'Abandonado' && status !== 'Abandonado'
  if (focus === 'resume') return game.hours > 0
  if (focus === 'progress') return Boolean(progress?.available && progress.achievements > 0 && !progress.complete && !progress.platinum)
  return !dropped && (focus !== 'short' || game.duration != null)
}

/** Filtro escolhido agora exige o dado; limite salvo no perfil só elimina quando o dado é conhecido. */
function matches(game, criteria, profile) {
  if (criteria.genre && !game.genres.some(genre => normalize(genre) === normalize(criteria.genre))) return false
  if (criteria.platform && !game.platforms.includes(criteria.platform)) return false
  const within = (value, chosen, saved, accepts) => chosen != null ? value != null && accepts(value, chosen) : saved == null || value == null || accepts(value, saved)
  const atMost = (value, limit) => value <= limit, atLeast = (value, limit) => value >= limit
  return within(game.duration, criteria.maxDuration, profile.maxDuration, atMost)
    && within(game.rating, criteria.minRating, profile.minRating, atLeast)
    && within(game.difficulty, criteria.maxDifficulty, profile.maxDifficulty, atMost)
}

const number = value => value.toLocaleString('pt-BR', { maximumFractionDigits: 1, useGrouping: false })
function score(game, { focus }, profile, taste, progress) {
  const reasons = []
  let points = 0, total = GENRE + RATING + PRIORITY + FAVORITE
  const ratio = progress?.available && progress.totalAchievements > 0 ? progress.achievements / progress.totalAchievements : 0
  if (focus === 'short') {
    total += FOCUS; points += FOCUS * Math.max(0, 1 - game.duration / 60)
    reasons.push(`Dura cerca de ${number(game.duration)}h`)
  } else if (focus === 'progress') {
    total += FOCUS; points += FOCUS * ratio
    reasons.push(`Faltam ${progress.remaining} de ${progress.totalAchievements} conquistas (${Math.round(progress.percentage)}% concluído)`)
  } else if (focus === 'resume') {
    // Quem foi mais longe está mais perto de terminar; sem conquistas conhecidas, vale parte do tempo investido.
    const invested = Math.min(1, game.hours / 40)
    total += FOCUS; points += FOCUS * (ratio > 0 ? 0.7 * ratio + 0.3 * invested : 0.4 * invested)
    reasons.push(`Você parou com ${number(game.hours)}h jogadas${ratio > 0 ? ` e ${Math.round(ratio * 100)}% das conquistas` : ''}`)
  } else if (game.hours <= 0) reasons.push('Você ainda não começou')

  points += GENRE * taste.affinity(game)
  const reason = taste.reason(game)
  if (reason) reasons.push(reason)
  points += RATING * (game.rating == null ? UNKNOWN : game.rating / 10)
  if (game.rating != null) reasons.push(`${game.rating >= 8 ? 'Muito bem avaliado: ' : 'Nota '}${number(game.rating)}/10`)
  if (game.backlog) points += PRIORITY * { Alta: 1, Média: 0.5, Baixa: 0 }[game.priority]
  if (game.backlog && game.priority === 'Alta') reasons.push('Prioridade alta no seu backlog')
  if (game.favorite) { points += FAVORITE; reasons.push('Está nos seus favoritos') }
  if (profile.platforms.length) {
    total += PLATFORM
    if (game.platforms.some(platform => profile.platforms.includes(platform))) points += PLATFORM
  }
  return { game, exact: points * 100 / total, reasons }
}

/** Gosto do jogador: gêneros do perfil e o envolvimento médio com os jogos de cada gênero, para o gênero mais comum não dominar. */
function createTaste(games, profile) {
  const PRIOR = 5 // Gêneros com poucos jogos ficam perto da média geral.
  const preferred = new Set(profile.genres.map(normalize))
  const engagement = new Map()
  let sum = 0, count = 0
  for (const game of games) {
    const value = Math.log1p(game.hours) + (game.status === 'Concluído' ? 2 : 0) + (game.favorite ? 3 : 0)
    if (game.genres.length) { sum += value; count++ }
    for (const genre of game.genres.map(normalize)) {
      const current = engagement.get(genre) || { sum: 0, count: 0, hours: 0 }
      engagement.set(genre, { sum: current.sum + value, count: current.count + 1, hours: current.hours + game.hours })
    }
  }
  const average = count ? sum / count : 0
  const weight = new Map([...engagement].map(([genre, stats]) => [genre, (stats.sum + PRIOR * average) / (stats.count + PRIOR)]))
  const lowest = weight.size ? Math.min(...weight.values()) : 0, highest = weight.size ? Math.max(...weight.values()) : 0
  const learned = genre => highest > lowest ? ((weight.get(normalize(genre)) ?? average) - lowest) / (highest - lowest) : UNKNOWN
  return {
    affinity(game) {
      if (!game.genres.length || !preferred.size && highest === 0) return UNKNOWN
      const known = game.genres.reduce((total, genre) => total + learned(genre), 0) / game.genres.length
      if (!preferred.size) return known
      return 0.6 * (game.genres.some(genre => preferred.has(normalize(genre))) ? 1 : 0) + 0.4 * known
    },
    reason(game) {
      const favorite = [...game.genres].sort().find(genre => preferred.has(normalize(genre)))
      if (favorite) return `${favorite} está entre seus gêneros favoritos`
      const best = [...game.genres].sort((a, b) => learned(b) - learned(a) || compare(b, a))[0]
      const stats = best && engagement.get(normalize(best))
      return stats && weight.get(normalize(best)) > average && stats.hours >= 10 ? `Você já jogou ${Math.round(stats.hours)}h de ${best}` : null
    },
  }
}
