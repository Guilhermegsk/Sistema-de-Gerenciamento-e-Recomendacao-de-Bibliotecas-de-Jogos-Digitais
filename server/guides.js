import { call, getJson, PlatformError, unavailable } from './http.js'
import { comparable, decode, plain } from './text.js'

const COMMUNITY = 'https://steamcommunity.com'
const MAX_PAGE = 6_000_000
const FAILURE = 'Não foi possível consultar os guias da comunidade Steam. Tente novamente em instantes.'
const RESTRICTED = 'A Steam pede confirmação de idade para ver os guias deste jogo. Abra a página da comunidade para continuar por lá.'

const guideUrl = id => `${COMMUNITY}/sharedfiles/filedetails/?id=${id}`
const first = (html, pattern) => plain(pattern.exec(html)?.[1] || '')

async function page(url) {
  const response = await call(url)
  if (response.status === 429) throw new PlatformError(429, 'A Steam limitou as consultas por alguns minutos. Tente novamente mais tarde.')
  if (response.status >= 300 && response.status < 400 || response.status === 404) return ''
  const html = response.ok ? await response.text() : ''
  if (!html || html.length > MAX_PAGE) throw unavailable(FAILURE)
  return html
}

/** Jogos de outras plataformas são procurados pelo título; só vale o mesmo nome, para não trazer guias de outro jogo. */
async function findApp(title) {
  const wanted = comparable(title)
  if (!wanted) return null
  const { items } = await getJson(`https://store.steampowered.com/api/storesearch/?${new URLSearchParams({ term: title.replace(/[™®©]/g, ''), l: 'brazilian', cc: 'br' })}`)
  return (items || []).find(item => item.type === 'app' && comparable(item.name) === wanted)?.id ?? null
}

/** Guias mais bem avaliados na comunidade Steam, sem usar a conta do usuário. */
export async function findGuides({ appId, title, search, portuguese }) {
  const app = appId || await findApp(title)
  if (!app) return { appId: null, restricted: false, items: [] }
  const query = new URLSearchParams({ browsefilter: 'toprated', l: 'brazilian' })
  if (search) query.set('searchText', search)
  if (portuguese) query.set('requiredtags[]', 'brazilian')
  const html = await page(`${COMMUNITY}/app/${app}/guides/?${query}`)
  if (html.includes('contentcheck_desc_ctn')) return { appId: app, restricted: true, message: RESTRICTED, items: [] }
  const items = html.split('class="workshopItemCollectionContainer"').slice(1).flatMap(card => {
    const id = /data-publishedfileid="([0-9]{1,20})"/.exec(card)?.[1]
    const name = first(card, /class="workshopItemTitle">([\s\S]*?)<\/div>/)
    if (!id || !name) return []
    return [{
      id, url: guideUrl(id), title: name.slice(0, 200), author: first(card, /class="workshopItemAuthorName">([\s\S]*?)<\/span>/),
      description: first(card, /class="workshopItemShortDesc">([\s\S]*?)<\/div>/),
      image: link(/class="workshopItemPreviewImage[^"]*" src="([^"]+)"/.exec(card)?.[1]),
      stars: Number(/\/([1-5])-star/.exec(card)?.[1]) || null,
    }]
  })
  return { appId: app, restricted: false, items }
}

export async function readGuide(id) {
  const html = await page(`${guideUrl(id)}&l=brazilian`)
  if (html.includes('contentcheck_desc_ctn')) throw new PlatformError(403, RESTRICTED)
  const body = html.indexOf('class="guide subSections"')
  if (body < 0) throw new PlatformError(404, 'Este guia não está mais disponível na comunidade Steam.')
  const head = html.slice(0, body)
  const sections = html.slice(body).split('<div class="subSection detailBox"').slice(1).map(section => {
    const start = /class="subSectionDesc">/.exec(section)
    return {
      title: first(section, /class="subSectionTitle">([\s\S]*?)<\/div>/),
      content: start ? parseContent(section.slice(start.index + start[0].length)) : [],
    }
  }).filter(section => section.title || section.content.length)
  return { id, url: guideUrl(id), title: first(head, /class="workshopItemTitle">([\s\S]*?)<\/div>/).slice(0, 200),
    author: first(head, /class="guideAuthors">([\s\S]*?)<\/div>/).replace(/^Por\s+/i, ''), sections }
}

/** Só endereços http(s); desfaz o redirecionamento de aviso da Steam. */
function link(value) {
  try {
    let url = new URL(decode(value))
    if (url.hostname === 'steamcommunity.com' && url.pathname.startsWith('/linkfilter')) url = new URL(url.searchParams.get('u') || url.searchParams.get('url'))
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch { return null }
}

const TAGS = new Map(Object.entries({ b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', ul: 'ul', ol: 'ol', li: 'li', blockquote: 'quote' }))
const CLASSES = new Map(Object.entries({ bb_h1: 'h', bb_h2: 'h', bb_h3: 'h', bb_code: 'code', bb_spoiler: 'spoiler', bb_strike: 's',
  bb_table: 'table', bb_table_tr: 'tr', bb_table_th: 'th', bb_table_td: 'td', bb_quoteauthor: 'b' }))
const MAX_DEPTH = 40

/**
 * Converte a formatação da seção em uma árvore { t: tipo, c: conteúdo } com tipos conhecidos.
 * O HTML externo nunca chega à tela; marcações desconhecidas viram apenas o texto que contêm.
 */
function parseContent(html) {
  const root = [], stack = []
  let target = root, skip = null
  const tokens = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)|</gi
  for (const [token, closing, rawTag, attributes, text] of html.matchAll(tokens)) {
    const tag = rawTag?.toLowerCase()
    if (skip) { if (closing && tag === skip) skip = null; continue }
    if (!tag) {
      const value = token.startsWith('<!--') ? '' : decode((text ?? token).replace(/[ \t\r\n]+/g, ' '))
      if (value) target.push(value)
      continue
    }
    if (closing) {
      const index = stack.findLastIndex(item => item.tag === tag)
      if (index < 0) { if (tag === 'div') break; continue } // fim da seção
      target = stack[index].parent
      stack.length = index
      continue
    }
    if (tag === 'script' || tag === 'style') { skip = tag; continue }
    if (tag === 'br' || tag === 'hr') { target.push({ t: tag }); continue }
    if (tag === 'img') {
      const src = link(/\ssrc="([^"]*)"/i.exec(attributes)?.[1])
      if (src) target.push({ t: 'img', src })
      continue
    }
    if (['input', 'source', 'link', 'meta', 'wbr'].includes(tag)) continue
    const classes = (/\sclass="([^"]*)"/i.exec(attributes)?.[1] || '').split(/\s+/)
    const type = classes.map(name => CLASSES.get(name)).find(Boolean) || TAGS.get(tag)
    // Nas imagens ampliáveis, o link aponta para a própria imagem.
    const href = tag === 'a' && !classes.includes('modalContentLink') ? link(/\shref="([^"]*)"/i.exec(attributes)?.[1]) : null
    const parent = target
    if ((type || href) && stack.length < MAX_DEPTH) {
      const node = href ? { t: 'a', href, c: [] } : { t: type, c: [] }
      target.push(node)
      target = node.c
    }
    stack.push({ tag, parent })
  }
  const start = root.findIndex(node => !blank(node))
  return start < 0 ? [] : root.slice(start, root.findLastIndex(node => !blank(node)) + 1)
}
const blank = node => node.t === 'br' || typeof node === 'string' && !node.trim()
