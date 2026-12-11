import { call, PlatformError, unavailable } from './http.js'
import { comparable, decode, plain } from './text.js'

/**
 * Ficha da platina publicada pelo PowerPyx, site que permite consulta automática em seu robots.txt.
 * São extraídos só os dados objetivos e notas curtas; o guia completo continua no site de origem.
 */
const SITE = 'https://www.powerpyx.com'
const CACHE = 6 * 3600_000
const known = new Map() // reaproveitado enquanto a função estiver ativa, para consultar pouco o site

async function cached(url, read) {
  const current = known.get(url)
  if (current?.until > Date.now()) return current.value
  const response = await call(url)
  if (response.status === 429) throw new PlatformError(429, 'O PowerPyx limitou as consultas por alguns minutos. Tente novamente mais tarde.')
  const html = response.ok ? await response.text() : ''
  if (!html || html.length > 6_000_000) throw unavailable('Não foi possível consultar o PowerPyx. Tente novamente em instantes.')
  const value = read(html)
  if (known.size > 500) known.clear()
  known.set(url, { value, until: Date.now() + CACHE })
  return value
}

/** Índice de todos os guias do site: [endereço, nome do jogo]. */
function readIndex(html) {
  const links = new Map()
  for (const [, path, text] of html.matchAll(/<a\s[^>]*href="https:\/\/www\.powerpyx\.com\/([\w/.-]+)"[^>]*>([^<]+)/g)) {
    if (!/trophy-guide|^guides\/[\w.-]+\.html$/.test(path)) continue
    const name = plain(text).replace(/\s+trophy guide.*$/i, '')
    if (name && !links.has(path)) links.set(path, name)
  }
  return [...links]
}

/** Só o mesmo título. O ano entre parênteses é ignorado quando não há dúvida entre dois jogos. */
function match(index, title) {
  const wanted = comparable(title)
  if (!wanted) return null
  const exact = index.filter(([, name]) => comparable(name) === wanted)
  const found = exact.length ? exact : index.filter(([, name]) => comparable(name.replace(/\s*\(\d{4}\)$/, '')) === wanted)
  return found.length === 1 ? found[0] : null
}

const number = value => Number(value.replace(',', '.'))
const count = text => /^\s*\d/.test(text) ? parseInt(text, 10) : /^\s*(none|no|nothing|zero)\b/i.test(text) ? 0 : null
const grades = html => {
  const result = { platinum: 0, gold: 0, silver: 0, bronze: 0 }
  // O primeiro par de parênteses traz a contagem; depois dele podem vir troféus citados no texto.
  for (const [, amount, grade] of html.split(')')[0].matchAll(/(\d+)\s*<img[^>]*title="(Platinum|Gold|Silver|Bronze) Trophy"/g)) result[grade.toLowerCase()] += Number(amount)
  return result
}
const sum = (first, second) => Object.fromEntries(Object.keys(first).map(key => [key, first[key] + second[key]]))

function readSheet(html) {
  const anchor = html.search(/Estimated trophy difficulty/i)
  if (anchor < 0) return null // guias antigos não têm a ficha
  const start = html.lastIndexOf('<ul', anchor), end = html.slice(anchor).search(/<h[1-4][\s>]/i)
  const list = html.slice(Math.max(start, 0), end < 0 ? anchor + 20_000 : anchor + end)
  const fields = new Map()
  for (const item of list.split(/<li\b[^>]*>/i).slice(1)) {
    const [, , label, value] = /^\s*<(b|strong)>([^<]{3,70})<\/\1>([\s\S]*)/i.exec(item) || []
    if (label) fields.set(plain(label).replace(/[?:\s]+$/, '').toLowerCase(), value.replace(/^\s*[?:]+\s*/, ''))
  }
  const text = (...labels) => { const label = labels.find(name => fields.has(name)); return label ? plain(fields.get(label)) : '' }
  const difficulty = text('estimated trophy difficulty'), time = text('approximate amount of time to platinum', 'approximate amount of time to 100%')
  const missable = text('number of missable trophies'), online = text('online trophies'), playthroughs = text('minimum playthroughs', 'minimum number of playthroughs')
  const affects = text('does difficulty affect trophies')
  const rate = /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*\/\s*10/.exec(difficulty)
  const hours = /(\d+(?:[.,]\d+)?)\s*h?(?:ours)?\s*(?:(?:[-–]|to)\s*(\d+(?:[.,]\d+)?))?\s*h?(?:ours)?\s*(\+)?/i.exec(time)
  const range = found => found ? { min: number(found[1]), max: number(found[2] || found[1]) } : null
  const total = fields.get('total trophies'), offline = fields.get('offline trophies')
  const trophies = total || offline ? grades(total || offline) : null
  const byGrade = trophies && !total && fields.has('online trophies') ? sum(trophies, grades(fields.get('online trophies'))) : trophies
  const amount = byGrade ? Object.values(byGrade).reduce((all, value) => all + value, 0) : 0
  const notes = [['Dificuldade', difficulty], ['Tempo', time], ['Perdíveis', missable], ['Online', online], ['Jogadas', playthroughs],
    ['Nível de dificuldade', affects], ['Troféu mais difícil', text('hardest trophy')]]
  return {
    difficulty: range(rate), hours: hours ? { ...range(hours), more: Boolean(hours[3]) } : null,
    total: amount || count(plain(total || offline || '')), grades: amount ? byGrade : null,
    missable: count(missable), online: count(online), playthroughs: count(playthroughs) || null,
    difficultyMatters: /^no\b/i.test(affects) ? false : /^yes\b/i.test(affects) ? true : null,
    // Respostas de uma palavra já aparecem nos campos acima.
    notes: notes.filter(([label, note]) => note.length > (label === 'Troféu mais difícil' ? 1 : 12)).map(([label, note]) => ({ label, text: note.length > 220 ? `${note.slice(0, 217).trimEnd()}…` : note })),
  }
}

export async function findRoadmap(title) {
  const found = match(await cached(`${SITE}/guides/`, readIndex), title)
  if (!found) return { found: false }
  const url = `${SITE}/${decode(found[0])}`
  return { found: true, source: 'PowerPyx', title: found[1], url, sheet: await cached(url, readSheet) }
}
