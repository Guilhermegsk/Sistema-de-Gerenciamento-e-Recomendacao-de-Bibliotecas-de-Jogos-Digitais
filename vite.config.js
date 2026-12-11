import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { findBrowser } from './server/local/browser.js'

const root = import.meta.dirname

/** Executa localmente as mesmas funções da pasta /api que a Vercel executa em produção. */
function vercelFunctions() {
  const handle = (load, local) => async (req, res, next) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    if (!/^\/api(\/[a-z]+)+$/.test(url.pathname)) return next()
    const file = join(root, local[url.pathname] || `${url.pathname}.js`)
    const handler = existsSync(file) && (await load(file))[req.method]
    if (!handler) { res.statusCode = 404; return res.end() }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const headers = new Headers(Object.entries(req.headers).filter(([name, value]) => !name.startsWith(':') && typeof value === 'string'))
    const response = await handler(new Request(url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }))
    res.statusCode = response.status
    response.headers.forEach((value, name) => { if (name !== 'set-cookie') res.setHeader(name, value) })
    if (response.headers.getSetCookie().length) res.setHeader('set-cookie', response.headers.getSetCookie())
    res.end(Buffer.from(await response.arrayBuffer()))
  }
  const serve = (load, local = {}) => {
    const run = handle(load, local)
    // O navegador cancela consultas ao trocar de tela; a conexão encerrada não pode derrubar o servidor.
    return (req, res, next) => run(req, res, next).catch(error => { if (!res.destroyed) next(error) })
  }
  return {
    name: 'sgrbj-vercel-functions',
    configureServer(server) {
      // Login em janela separada: só em desenvolvimento, quando há um navegador instalado nesta máquina.
      if (findBrowser()) process.env.SGRBJ_LOGIN_WINDOW = '1'
      server.middlewares.use(serve(file => server.ssrLoadModule(file), { '/api/login': 'server/local/login.js' }))
    },
    configurePreviewServer(server) {
      const [{ headers }] = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8')).headers
      server.middlewares.use((req, res, next) => { headers.forEach(({ key, value }) => res.setHeader(key, value)); next() })
      server.middlewares.use(serve(file => import(pathToFileURL(file))))
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, root, '')
  for (const key of ['STEAM_API_KEY', 'SESSION_SECRET', 'PSN_CLIENT_ID', 'PSN_CLIENT_SECRET', 'PUBLIC_URL']) if (env[key]) process.env[key] = env[key]
  // Sem um segredo próprio, os vínculos feitos em desenvolvimento valem até o servidor local reiniciar.
  if (command === 'serve') process.env.SESSION_SECRET ||= randomBytes(32).toString('hex')
  return { plugins: [react(), vercelFunctions()] }
})
