import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Navegador instalado nesta máquina, ou null. */
export function findBrowser() {
  const windows = ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].map(name => process.env[name]).filter(Boolean)
    .flatMap(base => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe'].map(path => join(base, path)))
  return [process.env.BROWSER_PATH, ...windows,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge',
    '/usr/bin/brave-browser', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => path && existsSync(path)) || null
}

const pause = time => new Promise(done => setTimeout(done, time))
// Porta explícita: com 0 o Chrome se identifica aos sites como navegador automatizado, e aqui quem digita é o usuário.
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  })
})

/**
 * Abre uma janela com perfil temporário e vazio, separado do perfil pessoal do usuário.
 * A senha é digitada somente no site oficial; aqui só é lido o cookie de sessão solicitado.
 */
export async function openBrowser(url) {
  const profile = await mkdtemp(join(tmpdir(), 'sgrbj-login-'))
  const port = await freePort()
  const child = spawn(findBrowser(), [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--disable-sync', '--new-window',
    ...(process.env.BROWSER_ARGS || '').split(' ').filter(Boolean), url], { stdio: 'ignore' })
  let ended = false, socket = null, sequence = 0
  const pending = new Map()
  const finish = () => { ended = true; pending.forEach(({ reject }) => reject(new Error('Navegador encerrado.'))); pending.clear() }
  const exited = new Promise(done => child.once('exit', done).once('error', done))
  const stop = () => child.kill()
  process.once('exit', stop)

  function send(method, params = {}) {
    if (ended || !socket) return Promise.reject(new Error('Navegador encerrado.'))
    const id = ++sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('O navegador não respondeu.')) }, 5000)
      pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }
  const pages = async () => (await send('Target.getTargets')).targetInfos.filter(target => target.type === 'page')

  const browser = {
    /** Sem isto a janela pode abrir atrás das outras. */
    async show() {
      try {
        const [{ targetId }] = await pages()
        const { windowId } = await send('Browser.getWindowForTarget', { targetId })
        for (const windowState of ['minimized', 'normal']) await send('Browser.setWindowBounds', { windowId, bounds: { windowState } })
        await send('Target.activateTarget', { targetId })
      } catch { /* apenas estético */ }
    },
    /** A janela foi fechada pelo usuário ou o navegador terminou. */
    async closed() {
      try { return ended || !(await pages()).length } catch { return ended }
    },
    async cookies(name, domain) {
      const { cookies } = await send('Storage.getCookies')
      return cookies.filter(cookie => cookie.name === name && cookie.value && `.${cookie.domain.replace(/^\./, '')}`.endsWith(`.${domain}`)).map(cookie => cookie.value)
    },
    async close() {
      await send('Browser.close').catch(() => {})
      await Promise.race([exited, pause(3000)])
      stop()
      process.off('exit', stop)
      socket?.close()
      await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 }).catch(() => {})
    },
  }
  try {
    const deadline = Date.now() + 20000
    let endpoint = null
    while (!endpoint) {
      if (Date.now() > deadline) throw new Error('O navegador não iniciou a tempo.')
      try { endpoint = (await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(5000) })).json()).webSocketDebuggerUrl }
      catch { await pause(200) }
    }
    socket = new WebSocket(endpoint)
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('Não foi possível acompanhar a janela de login.')) })
    socket.onmessage = event => {
      const { id, result, error } = JSON.parse(event.data)
      const reply = pending.get(id)
      if (!reply) return
      pending.delete(id)
      if (error) reply.reject(new Error('Comando recusado.')); else reply.resolve(result)
    }
    socket.onclose = socket.onerror = finish
    return browser
  } catch (error) { await browser.close(); throw error }
}
