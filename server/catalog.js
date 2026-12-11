import { getJson, PlatformError } from './http.js'

// Mesmos nomes usados pelos filtros e preferências da aplicação.
const NAMES = {
  ACTION: 'Ação', ADVENTURE: 'Aventura', ROLE_PLAYING_GAMES: 'RPG', SIMULATION: 'Simulação', SIMULATOR: 'Simulação', PUZZLE: 'Puzzle',
  SHOOTER: 'Tiro', RACING: 'Corrida', FIGHTING: 'Luta', SPORTS: 'Esporte', STRATEGY: 'Estratégia', HORROR: 'Terror', ARCADE: 'Arcade',
  CASUAL: 'Casual', FAMILY: 'Família', UNIQUE: 'Original', PLATFORMER: 'Plataforma', PARTY: 'Festa', FITNESS: 'Fitness',
  'MUSIC/RHYTHM': 'Música', INDIE: 'Indie', EDUCATIONAL: 'Educativo', BRAIN_TRAINING: 'Puzzle',
}
const PARALLEL = 8
const known = new Map() // reaproveitado enquanto a função estiver ativa

/** Gêneros e nota média nos catálogos públicos; não usa a sessão do usuário. */
export async function findDetails(items) {
  const result = {}, queue = [...items]
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let item; (item = queue.shift());) {
      let details = { genres: [], rating: null }
      if (item.appId) details = await steam(item.appId)
      else for (const titleId of item.titleIds) {
        if (details.genres.length && details.rating != null) break
        const other = await playStation(titleId)
        details = { genres: details.genres.length ? details.genres : other.genres, rating: details.rating ?? other.rating }
      }
      if (details.genres.length || details.rating != null) result[item.externalId] = details
    }
  }))
  return result
}

async function cached(key, source, read) {
  if (known.has(key)) return known.get(key)
  let data
  try { data = await source() } catch (error) { if (!(error instanceof PlatformError)) throw error }
  if (!data) return { genres: [], rating: null } // falha: tenta de novo na próxima importação
  const details = read(data)
  if (known.size > 5000) known.clear()
  known.set(key, details)
  return details
}
const names = values => [...new Set(values.filter(name => name && name.length <= 80))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

async function concept(titleId, country, language) {
  try {
    const reply = await getJson(`https://m.np.playstation.com/api/catalog/v2/titles/${titleId}/concepts?age=99&country=${country}&language=${language}`)
    return Array.isArray(reply) ? reply[0] : reply
  } catch (error) {
    if (error instanceof PlatformError) return null // sem página na loja desta região
    throw error
  }
}
const playStation = titleId => cached(`psn:${titleId}`, async () => {
  const found = await concept(titleId, 'BR', 'pt-BR')
  return found?.genres?.length ? found : await concept(titleId, 'US', 'en-US') || found
}, data => {
  const localized = Object.fromEntries((data.localizedGenres || []).map(item => [item.type, item.value]))
  // Média de 1 a 5 da loja, na escala de 0 a 10; poucas avaliações não formam uma média.
  const score = Number(data.starRating?.score) * 2 || 0
  return {
    genres: names((data.genres || []).filter(type => type !== 'N/A').map(type => NAMES[type] || localized[type])),
    rating: score > 0 && score <= 10 && Number(data.starRating.total) >= 10 ? Math.round(score * 10) / 10 : null,
  }
})

const steam = appId => cached(`steam:${appId}`, async () => {
  const reply = await getJson(`https://store.steampowered.com/api/appdetails?appids=${appId}&filters=genres,metacritic&l=brazilian`)
  return reply[appId]?.data || {} // jogo fora da loja: não há o que tentar de novo
}, data => {
  const score = Number(data.metacritic?.score) / 10 || 0
  return { genres: names((data.genres || []).map(item => item.description)), rating: score > 0 && score <= 10 ? score : null }
})
