import { missing } from './errors.js'
import { markCompleted } from './library.js'

/** Progresso de conquistas por jogo: totais recebidos na importação e, depois, a lista detalhada. */
const HOUR = 3600_000
const complete = sync => sync.platinum || sync.total > 0 && sync.obtained === sync.total
const percentage = (count, total) => total > 0 ? Math.round(count * 10000 / total) / 100 : 0

export function progressView(entryId, sync) {
  if (!sync || sync.total == null) {
    return { entryId, available: false, message: 'Conquistas ainda não sincronizadas ou indisponíveis para este jogo.', achievements: null,
      totalAchievements: null, remaining: null, percentage: null, complete: false, platinum: false, items: [], synced: null }
  }
  const { total, obtained, platinum, items = [] } = sync
  return { entryId, available: true, message: !total ? 'Este jogo não possui conquistas rastreadas.'
    : sync.detailedAt ? null : 'A lista de conquistas deste jogo ainda será baixada.',
  achievements: obtained, totalAchievements: total, remaining: total - obtained, percentage: percentage(obtained, total),
  complete: total > 0 && obtained === total, platinum, items, synced: sync.syncedAt }
}

/** Totais recebidos na sincronização: o progresso aparece já, e as listas são baixadas depois. */
export function recordSummaries(library, progress, platform, games, accepted) {
  const ratio = game => game.trophies?.total ? game.trophies.obtained / game.trophies.total : 0
  const best = new Map()
  for (const { row, id } of accepted) {
    const game = games[row - 1]
    // Na PlayStation os totais vêm na própria lista; na Steam, só há o que consultar em jogos iniciados.
    if (!game.trophies && (platform === 'PlayStation' || !(game.hours > 0))) continue
    const current = best.get(id)
    if (!current || game.trophies && (!current.trophies || ratio(game) > ratio(current))) best.set(id, game)
  }
  const now = Date.now()
  for (const [id, { trophies }] of best) {
    const entry = library.games.find(game => game.id === id)
    if (!entry) continue
    const sync = progress[id]
    if (!trophies) {
      // A plataforma não informa se houve mudança; não vale baixar tudo de novo a cada login.
      if (sync && (sync.platform !== platform || sync.detailedAt > now - 12 * HOUR)) continue
      progress[id] = { total: null, obtained: null, platinum: false, items: [], ...sync, platform, detailedAt: null, triedAt: null, syncedAt: new Date().toISOString() }
      continue
    }
    // Jogo em mais de uma plataforma: vale a de maior progresso.
    if (sync && sync.platform !== platform && sync.total != null && sync.obtained * trophies.total > trophies.obtained * sync.total) continue
    const changed = !sync || sync.platform !== platform || sync.total !== trophies.total || sync.obtained !== trophies.obtained
    progress[id] = { ...sync, items: sync?.platform === platform ? sync.items : [], platform, ...trophies, syncedAt: new Date().toISOString(),
      detailedAt: changed ? null : sync.detailedAt, triedAt: changed ? null : sync.triedAt }
    if (complete(progress[id])) markCompleted(entry)
  }
}

/** Jogos cuja lista de conquistas ainda precisa ser baixada, dos mais avançados para os menos. */
export function pendingGames(library, progress) {
  return library.games.filter(({ id }) => {
    const sync = progress[id]
    return sync && !sync.detailedAt && sync.total !== 0 && library.connections[sync.platform] && !(sync.triedAt > Date.now() - HOUR)
  }).sort((a, b) => (progress[b.id].obtained || 0) - (progress[a.id].obtained || 0))
}

/** Plataforma e identificador usados para consultar as conquistas; a fonte já escolhida é mantida. */
export function achievementSource(entry, sync, connections) {
  const links = entry.links.filter(link => link.externalId && connections[link.platform])
  return links.find(link => link.platform === sync?.platform) || links[0] || null
}

export function markMissable(entry, progress, code, missable) {
  const item = progress[entry.id]?.items.find(current => current.code === code)
  if (!item) throw missing('Conquista não localizada.')
  item.missable = Boolean(missable)
  return progressView(entry.id, progress[entry.id])
}

export function recordAchievements(entry, progress, platform, received) {
  const previous = progress[entry.id]
  // Preserva a classificação feita pelo jogador entre uma sincronização e outra.
  const missable = new Map(previous?.platform === platform ? previous.items.map(item => [item.code, item.missable]) : [])
  const items = [...new Map(received.map(item => [item.code, { ...item, missable: item.missable ?? missable.get(item.code) ?? null }])).values()]
    .sort((a, b) => a.code.localeCompare(b.code, 'pt-BR', { numeric: true }))
  const now = Date.now()
  const sync = progress[entry.id] = {
    platform, items, total: items.length, obtained: items.filter(item => item.obtained).length,
    platinum: items.some(item => item.type === 'PLATINUM' && item.obtained), detailedAt: now, triedAt: null, syncedAt: new Date(now).toISOString(),
  }
  if (complete(sync) && !(previous && complete(previous))) markCompleted(entry)
  return progressView(entry.id, sync)
}
