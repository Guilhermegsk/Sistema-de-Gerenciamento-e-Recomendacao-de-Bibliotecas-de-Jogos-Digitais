/** Leitura de textos em páginas HTML externas e comparação de títulos entre sites. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9' }

export const decode = text => text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/gi, (entity, name) => {
  if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
})
export const plain = html => decode(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()

/** Mesmo jogo com grafias diferentes: "The Last of Us™ Part II" e "The Last of Us 2". */
export const comparable = title => title.normalize('NFD').replace(/[̀-ͯ™®©]/g, '').toLowerCase()
  .replace(/\b(game of the year|goty|complete|definitive|deluxe|standard|digital|ultimate|enhanced|special) edition\b|\bps[45]\b/g, ' ')
  .replace(/['’‘]/g, '').replace(/\bdirectors cut\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  .replace(/(?<= )(?:part )?(ii|iii|iv|v|vi|vii|viii|ix)\b/g, (match, number) => ROMAN[number]).replace(/(?<= )part (?=\d+\b)/g, '')
