import { normalize } from '../data/games.js'
import { invalid } from './errors.js'
import { parsePlatform, parsePriority, parseStatus, readGame } from './library.js'

const MAX_ROWS = 5001, MAX_COLUMNS = 100
export const TEMPLATE = '\uFEFFtitulo;plataforma;genero;status;horas;duracao;prioridade\nMeu novo jogo;Steam;Aventura;Não iniciado;0;15;Alta\n'

/** Lê um CSV ou Excel no próprio navegador; o arquivo não é enviado a lugar nenhum. */
export async function parseImport(file) {
  if (!file.size) throw invalid('O arquivo está vazio.')
  if (file.size > 5 * 1024 * 1024) throw invalid('O arquivo deve ter até 5 MB.')
  const name = file.name.toLowerCase()
  let rows
  if (name.endsWith('.csv')) rows = readCsv(new TextDecoder().decode(await file.arrayBuffer()))
  else if (name.endsWith('.xlsx')) rows = await readExcel(new Uint8Array(await file.arrayBuffer()))
  else throw invalid('Selecione um arquivo CSV ou Excel (.xlsx).')
  return readRows(rows)
}

export function readCsv(source) {
  const text = source.replace(/^\uFEFF/, '')
  const delimiter = text.split(/\r?\n/, 1)[0].includes(';') ? ';' : ','
  const rows = []
  let row = [], value = '', quoted = false, closed = false
  const endValue = () => { row.push(value.trim()); value = ''; closed = false }
  const endRow = () => {
    endValue()
    if (row.length > 1 || row[0]) {
      if (rows.length >= MAX_ROWS) throw invalid('Importe até 5.000 jogos por arquivo.')
      rows.push(row)
    }
    row = []
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char !== '"') value += char
      else if (text[index + 1] === '"') { value += '"'; index++ }
      else { quoted = false; closed = true }
    } else if (char === delimiter) endValue()
    else if (char === '\n') endRow()
    else if (char === '\r') continue
    else if (char === '"' && !value.trim() && !closed) { quoted = true; value = '' }
    else if (closed && char.trim()) throw invalid('O CSV contém aspas ou delimitadores inválidos.')
    else if (!closed) value += char
  }
  if (quoted) throw invalid('O CSV contém aspas ou delimitadores inválidos.')
  if (value || row.length) endRow()
  return rows
}

async function readExcel(bytes) {
  const [{ readSheet }, { unzipSync, strFromU8 }] = await Promise.all([import('read-excel-file/universal-single-thread'), import('fflate')])
  let rows, formulas
  try {
    let expanded = 0
    // Confere o tamanho descompactado antes de ler e procura fórmulas na primeira aba.
    const files = unzipSync(bytes, { filter: file => {
      expanded += file.originalSize
      if (expanded > 60 * 1024 * 1024) throw new Error('Planilha descompactada grande demais.')
      return /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(file.name)
    } })
    const read = path => files[path] ? strFromU8(files[path]) : ''
    const id = /<(?:\w+:)?sheet\b[^>]*\br:id="([^"]+)"/.exec(read('xl/workbook.xml'))?.[1]
    const relation = [...read('xl/_rels/workbook.xml.rels').matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map(match => match[0]).find(item => item.includes(`Id="${id}"`))
    const target = /Target="\/?(?:xl\/)?([^"]+)"/.exec(relation || '')?.[1]
    formulas = /<(?:\w+:)?f[\s/>]/.test(read(`xl/${target}`))
    if (!formulas) rows = await readSheet(bytes)
  } catch { throw invalid('Não foi possível ler a planilha. Confira o formato do arquivo.') }
  if (formulas) throw invalid('Substitua fórmulas por valores antes de importar.')
  if (rows.length > MAX_ROWS) throw invalid('Importe até 5.000 jogos por arquivo.')
  if (rows.some(row => row.length > MAX_COLUMNS)) throw invalid('A planilha contém mais de 100 colunas.')
  return rows.map(row => row.map(value => String(value ?? '').trim()))
}

function readRows(rows) {
  if (rows.length < 2) throw invalid('A planilha precisa ter um cabeçalho e ao menos um jogo.')
  const headers = rows[0].map(normalize)
  const column = names => headers.findIndex(header => names.includes(header))
  const columns = {
    title: column(['titulo', 'nome', 'jogo', 'title']), platform: column(['plataforma', 'platform']), genre: column(['genero', 'genre']),
    status: column(['status']), hours: column(['horas', 'hours']), duration: column(['duracao', 'duration']),
    rating: column(['avaliacao', 'rating']), priority: column(['prioridade', 'priority']),
  }
  if (columns.title < 0) throw invalid('Não encontramos a coluna obrigatória titulo.')
  const items = [], rejected = [], seen = new Set()
  rows.slice(1).forEach((row, index) => {
    const value = key => row[columns[key]] ?? ''
    const title = value('title'), line = index + 2
    try {
      if (!title) throw invalid('Título ausente.')
      if (seen.has(normalize(title))) throw invalid('Jogo repetido na planilha.')
      const game = readGame({
        title, genres: value('genre') ? [value('genre')] : [], platforms: [value('platform') ? parsePlatform(value('platform')) : 'Manual'],
        status: value('status') ? parseStatus(value('status')) : 'Não iniciado', priority: value('priority') ? parsePriority(value('priority')) : 'Média',
        hours: number(value('hours')) ?? 0, duration: number(value('duration')), rating: number(value('rating')),
      })
      seen.add(normalize(title))
      items.push({ row: line, game, source: 'FILE', externalId: null })
    } catch (error) { rejected.push({ row: line, title: title || 'Sem título', reason: error.message }) }
  })
  return { total: rows.length - 1, items, rejected }
}
function number(value) {
  if (!value) return null
  const result = Number(value.replace(',', '.'))
  if (!Number.isFinite(result)) throw invalid('Valor numérico inválido.')
  return result
}
