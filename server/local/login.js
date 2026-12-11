import { randomUUID } from 'node:crypto'
import { saveAccount } from '../accounts.js'
import { badRequest, body, endpoint, json, owner, PlatformError } from '../http.js'
import { authorize } from '../playstation.js'
import { steamGames, steamSession } from '../steam.js'
import { openBrowser } from './browser.js'

/**
 * Login no site oficial em janela separada, com captura automática da sessão. Só existe no "npm run dev":
 * a janela abre na máquina em que o servidor roda, o que não faz sentido em um site publicado.
 */
const back = encodeURIComponent('https://www.playstation.com/pt-br/')
export const sites = {
  Steam: { url: 'https://steamcommunity.com/login/home/?goto=', cookie: 'steamLoginSecure', domain: 'steamcommunity.com' },
  PlayStation: { cookie: 'npsso', domain: 'sony.com', url: `https://web.np.playstation.com/api/session/v1/signin?redirect_uri=${
    encodeURIComponent(`https://io.playstation.com/central/auth/login?postSignInURL=${back}&cancelURL=${back}`)}&smcid=web%3Apdc` },
}
const LIMIT = 10 * 60_000, REJECTED_LIMIT = 30_000
const attempts = new Map()
const view = ({ id, platform, status, message = null }) => ({ id, platform, status, message })
const finish = (attempt, status, message) => Object.assign(attempt, { status, message })

async function connect(platform, session) {
  if (platform === 'PlayStation') return authorize(session)
  const account = steamSession(session)
  await steamGames(account) // a própria Steam confere a assinatura do token aqui
  return account
}

/** A janela só fecha depois que a plataforma aceitar a sessão: durante o login o cookie pode ter valores provisórios. */
async function follow(attempt) {
  const { platform } = attempt, site = sites[platform], deadline = Date.now() + LIMIT
  const rejected = new Map()
  let browser
  try {
    browser = await openBrowser(site.url)
    await browser.show()
    while (!attempt.account) {
      if (attempt.cancelled) return finish(attempt, 'CANCELLED', 'Login cancelado.')
      if (Date.now() > deadline) return finish(attempt, 'EXPIRED', 'O tempo para entrar na conta terminou. Tente novamente.')
      if (await browser.closed()) return finish(attempt, 'CANCELLED', 'A janela de login foi fechada antes da conclusão.')
      const found = await browser.cookies(site.cookie, site.domain).catch(() => [])
      for (const session of found.filter(value => !rejected.has(value))) {
        attempt.status = 'CONNECTING'
        try { attempt.account = await connect(platform, session); break }
        catch (error) {
          if (error.status !== 400) throw error
          // Registra só o tamanho: o valor dá acesso à conta.
          console.warn(`${platform}: sessão de ${session.length} caracteres ainda não aceita.`)
          rejected.set(session, { at: Date.now(), message: error.message })
        }
      }
      if (attempt.account) break
      const last = [...rejected.values()].at(-1)
      if (last && Date.now() - last.at > REJECTED_LIMIT) return finish(attempt, 'FAILED', last.message)
      attempt.status = 'WAITING'
      await new Promise(done => setTimeout(done, 1000))
    }
  } catch (error) {
    finish(attempt, 'FAILED', error instanceof PlatformError ? error.message : 'Não foi possível abrir a janela de login. Tente novamente.')
  } finally { await browser?.close() }
}

function owned(request) {
  const attempt = attempts.get(new URL(request.url).searchParams.get('id'))
  if (!attempt || attempt.owner !== owner(request)) throw new PlatformError(404, 'Login não localizado.')
  return attempt
}
function local(action) {
  return endpoint(request => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname)) throw new PlatformError(403, 'Este login só funciona no próprio computador.')
    return action(request)
  })
}

export const POST = local(async request => {
  const { platform } = await body(request), ownerId = owner(request)
  if (typeof platform !== 'string' || !Object.hasOwn(sites, platform)) throw badRequest('Esta plataforma não utiliza login em janela separada.')
  for (const [id, attempt] of attempts) if (attempt.owner === ownerId) { attempt.cancelled = true; attempts.delete(id) }
  const attempt = { id: randomUUID(), owner: ownerId, platform, status: 'WAITING', account: null, cancelled: false }
  attempts.set(attempt.id, attempt)
  void follow(attempt)
  return json(view(attempt))
})

/** Consulta o andamento. O vínculo é gravado aqui, pois a sessão cifrada volta como cookie desta resposta. */
export const GET = local(request => {
  const attempt = owned(request), { account, platform } = attempt
  if (!account) return json(view(attempt))
  attempt.account = null
  attempts.delete(attempt.id)
  return json(view(finish(attempt, 'CONNECTED', null)), { cookies: saveAccount(request, platform, attempt.owner, account) })
})

export const DELETE = local(request => {
  const attempt = owned(request)
  attempt.cancelled = true
  attempts.delete(attempt.id)
  return json({ ok: true })
})
