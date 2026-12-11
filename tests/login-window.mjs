/** Abre um Chrome real (sem janela visível) em um site local que imita a criação da sessão da Sony e da Steam. */
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { NPSSO, platformFetch, STEAM_ID } from './platforms.mjs'

process.env.SESSION_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'
process.env.BROWSER_ARGS = '--headless=new'
const real = globalThis.fetch
globalThis.fetch = (url, options) => {
  const target = new URL(url)
  if (target.hostname === '127.0.0.1') return real(url, options)
  // Com a sessão do usuário, a chave da API não é usada.
  if (target.host === 'api.steampowered.com') { assert.equal(target.searchParams.get('access_token'), token); target.searchParams.set('key', 'chave-de-teste') }
  return platformFetch(target, options)
}
const token = `x.${Buffer.from(JSON.stringify({ sub: STEAM_ID, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.y`
const { DELETE, GET, POST, sites } = await import('../server/local/login.js')
const server = createServer((request, response) => {
  // Um valor provisório aparece antes do definitivo, como em uma etapa intermediária do login.
  if (request.url === '/psn') { response.setHeader('Set-Cookie', 'npsso=provisorio; HttpOnly'); response.setHeader('Refresh', '4;url=/psn-recusado') }
  if (request.url === '/psn-recusado') { response.setHeader('Set-Cookie', `npsso=${'z'.repeat(90)}; HttpOnly`); response.setHeader('Refresh', '3;url=/psn-final') }
  if (request.url === '/psn-final') response.setHeader('Set-Cookie', `npsso=${NPSSO}; HttpOnly`)
  if (request.url === '/steam') response.setHeader('Set-Cookie', `steamLoginSecure=${encodeURIComponent(`${STEAM_ID}||${token}`)}; HttpOnly`)
  response.end('ok')
}).listen(0, '127.0.0.1')
await new Promise(done => server.once('listening', done))
const site = `http://127.0.0.1:${server.address().port}`
const base = 'http://localhost:5173/api/login', account = '00000000-0000-4000-8000-000000000000'
const request = (method, path = '', body, owner = account, url = base) => new Request(url + path, { method, body, headers: { origin: new URL(url).origin, 'x-sgrbj-account': owner } })
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('sgrbj-login-')).length
const before = profiles()
async function wait(id, statuses) {
  for (let count = 0; count < 60; count++) {
    const response = await GET(request('GET', `?id=${id}`)), data = await response.json()
    if (!statuses.includes(data.status)) return { response, data }
    await new Promise(done => setTimeout(done, 300))
  }
  throw new Error('Tempo esgotado.')
}
try {
  for (const [platform, path] of [['PlayStation', '/psn'], ['Steam', '/steam']]) {
    Object.assign(sites[platform], { url: site + path, domain: '127.0.0.1' })
    const { id } = await (await POST(request('POST', '', JSON.stringify({ platform })))).json()
    assert.equal((await GET(request('GET', `?id=${id}`, undefined, '11111111-1111-4111-8111-111111111111'))).status, 404)
    const { response, data } = await wait(id, ['WAITING', 'CONNECTING'])
    assert.equal(data.status, 'CONNECTED', data.message)
    assert.ok(response.headers.getSetCookie().length); assert.ok(!JSON.stringify(data).includes(NPSSO))
    console.log(`OK ${platform}: sessão capturada automaticamente`)
  }
  sites.PlayStation.url = `${site}/nada`
  const { id } = await (await POST(request('POST', '', JSON.stringify({ platform: 'PlayStation' })))).json()
  await new Promise(done => setTimeout(done, 2500))
  assert.equal((await DELETE(request('DELETE', `?id=${id}`))).status, 200)
  assert.equal((await POST(request('POST', '', '{"platform":"Steam"}', account, 'https://sgrbj.vercel.app/api/login'))).status, 403)
  for (let count = 0; count < 40 && profiles() > before; count++) await new Promise(done => setTimeout(done, 250))
  assert.equal(profiles(), before)
  console.log('OK cancelamento fecha a janela e apaga o perfil temporário')
} finally { server.close() }
