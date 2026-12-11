import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { expect as baseExpect } from 'playwright/test'
import { NPSSO, platformFetch, steamReturn } from './platforms.mjs'

process.env.STEAM_API_KEY = 'chave-de-teste'
process.env.SESSION_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'
const { preview } = await import('vite')
const server = await preview({ preview: { port: 4199, strictPort: true }, logLevel: 'error' })
globalThis.fetch = platformFetch
const base = 'http://localhost:4199', output = process.env.SCREENSHOTS
if (output) mkdirSync(output, { recursive: true })
const expect = baseExpect.configure({ timeout: 10000 })
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
const problems = [], hosts = new Set()
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1060 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
  page.on('request', request => { if (/^http/.test(request.url())) hosts.add(new URL(request.url()).host) })
  await context.route('https://steamcommunity.com/openid/login**', route => route.fulfill({ status: 302, headers: { location: steamReturn(route.request().url()) } }))
  await context.route('https://image.test/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="80"/>' }))
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const shot = async name => { if (output) { await page.waitForTimeout(350); await page.screenshot({ path: `${output}/${name}.png` }) } }
  const route = async (id, heading) => { await page.evaluate(value => { location.hash = `/${value}` }, id); await expect(page.locator('main h1')).toHaveText(heading) }
  const step = async (name, action) => { await action(); console.log(`OK ${name}`) }
  const card = name => page.locator('.platform-card').filter({ has: page.getByRole('heading', { name, exact: true }) })
  const open = async title => { await route('biblioteca', 'Sua biblioteca.'); await button(`Ver detalhes de ${title}`).click(); await expect(page.getByRole('dialog')).toBeVisible() }

  await step('cadastro e entrada', async () => {
    await page.goto(base); await expect(page).toHaveTitle(/sgrbj/); await shot('entrada')
    await button('Cadastre-se').click()
    await page.getByRole('textbox', { name: 'Seu nome' }).fill('Ana Teste')
    await page.getByRole('textbox', { name: 'E-mail' }).fill('ana@example.com')
    await page.getByLabel('Senha', { exact: true }).fill('senha-de-teste')
    await page.getByLabel('Confirmar senha').fill('senha-de-teste')
    await button('Criar conta').click()
    await expect(page.getByRole('status')).toContainText('Conta criada com sucesso'); await shot('conta-criada')
    await expect(page.getByRole('textbox', { name: 'E-mail' })).toHaveValue('ana@example.com')
    await page.getByLabel('Senha', { exact: true }).fill('senha-de-teste')
    await button('Entrar').click()
    await expect(page.locator('main h1')).toHaveText('Bom te ver, Ana.')
  })
  await step('inclusão manual e persistência após recarregar', async () => {
    await route('biblioteca', 'Sua biblioteca.')
    await button('Adicionar jogo').first().click()
    await page.getByRole('textbox', { name: 'Nome do jogo' }).fill('Stardew Valley')
    await page.getByRole('spinbutton', { name: 'Duração estimada (h)' }).fill('50')
    await button('Adicionar à biblioteca').click()
    await expect(page.locator('.game-card')).toHaveCount(1)
    await page.reload(); await expect(page.locator('.game-card')).toHaveCount(1)
  })
  await step('Steam: redirecionamento oficial, retorno e importação automática', async () => {
    await route('plataformas', 'Uma só coleção.')
    await button('Entrar com Steam').click()
    await expect(card('Steam').getByText('Conta conectada')).toBeVisible()
    await expect(page.locator('.import-report')).toContainText('Portal 2')
    await expect(card('Steam')).toContainText('3 jogos')
  })
  await step('PlayStation: código da sessão e importação', async () => {
    await button('Entrar com PlayStation').click()
    const field = page.getByLabel('Ou cole aqui o código da sessão (NPSSO)')
    await field.fill('incompleto'); await field.press('Enter')
    await expect(page.getByRole('alert')).toContainText('Não encontramos o código'); await shot('playstation')
    for (const [name, host] of [['Abrir login da Sony', 'web.np.playstation.com'], ['Já entrei, mostrar código', 'ca.account.sony.com']]) {
      await context.route(`https://${host}/**`, route => route.fulfill({ contentType: 'text/html', body: 'ok' }))
      const popup = page.waitForEvent('popup'); await button(name).click()
      const opened = await popup; assert.equal(new URL(opened.url()).host, host); await opened.close()
    }
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
    await page.evaluate(text => navigator.clipboard.writeText(text), `{"npsso":"${NPSSO}"}`)
    await button('Colar e conectar').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(card('PlayStation')).toContainText('4 jogos'); await shot('plataformas')
  })
  await step('planilhas CSV e Excel', async () => {
    const input = page.getByLabel('Arquivo da biblioteca')
    await input.setInputFiles({ name: 'jogos.csv', mimeType: 'text/csv', buffer: Buffer.from('titulo;duracao\nCeleste;8\nInside;4\n') })
    await expect(page.locator('.rejected-table')).toContainText('Jogo já cadastrado.')
    await input.setInputFiles('tests/fixtures/biblioteca.xlsx')
    await expect(page.locator('.import-report')).toContainText('biblioteca.xlsx')
    const download = page.waitForEvent('download'); await button('Baixar modelo CSV').click()
    assert.equal((await download).suggestedFilename(), 'modelo-biblioteca-sgrbj.csv')
  })
  await step('pesquisa e filtros', async () => {
    await route('biblioteca', 'Sua biblioteca.'); await shot('biblioteca')
    await page.getByRole('textbox', { name: 'Pesquisar jogos' }).fill('PORTAL')
    await expect(page.locator('.game-card')).toHaveCount(1)
    await page.getByRole('textbox', { name: 'Pesquisar jogos' }).fill('')
    await page.getByRole('combobox', { name: 'Filtrar por plataforma' }).selectOption('PlayStation')
    await expect(page.locator('.game-card')).toHaveCount(4)
    await page.getByRole('combobox', { name: 'Filtrar por plataforma' }).selectOption({ index: 0 })
  })
  await step('detalhes, conquistas perdíveis e guias', async () => {
    await open('Portal 2')
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: /^Conquistas/ }).or(dialog.getByRole('tab', { name: /^Conquistas/ })).first().click()
    await expect(dialog.getByText('Segundo', { exact: true })).toBeVisible()
    await button('Marcar Segundo como perdível').click()
    await dialog.getByLabel('Mostrar apenas conquistas perdíveis').check()
    await expect(dialog.locator('.achievement-item')).toHaveCount(1); await shot('conquistas-jogo')
    await dialog.getByRole('button', { name: /^Guias/ }).or(dialog.getByRole('tab', { name: /^Guias/ })).first().click()
    await page.getByLabel('Título do guia').fill('Guia completo'); await page.getByLabel('URL do guia').fill('https://example.com/guia')
    await button('Salvar guia').click()
    await expect(dialog.getByText('Guia completo')).toBeVisible()
    await page.keyboard.press('Escape')
  })
  await step('favoritos, backlog, recomendações, conquistas e perfil', async () => {
    await route('biblioteca', 'Sua biblioteca.'); await button('Favoritar Portal 2').click()
    await route('favoritos', 'Seus favoritos.'); await expect(page.locator('.game-card')).toHaveCount(1)
    await route('backlog', 'Seu backlog.')
    await page.getByRole('combobox', { name: 'Prioridade de Hades' }).selectOption('Alta')
    await page.getByRole('combobox', { name: 'Status de Hades' }).selectOption('Jogando')
    await expect(page.getByRole('combobox', { name: 'Status de Hades' })).toHaveValue('Jogando'); await shot('backlog')
    await route('recomendacoes', 'Seu próximo play.'); await expect(page.locator('.ranking-card').first()).toBeVisible(); await shot('recomendacoes')
    await route('conquistas', 'Histórias e conquistas.'); await expect(page.locator('.achievement-card').filter({ hasText: 'Platina' })).toHaveCount(1); await shot('conquistas')
    await route('perfil', 'Do seu jeito.'); await button('RPG').click(); await button('Salvar alterações').click()
    await expect(page.getByText('Perfil e preferências salvos.')).toBeVisible(); await shot('perfil')
    await page.reload(); await expect(button('RPG')).toHaveAttribute('aria-pressed', 'true')
  })
  await step('remover jogo exige confirmação', async () => {
    await open('Returnal')
    await page.getByRole('dialog').getByRole('button', { name: /^Remover/ }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: /^Confirmar|^Sim|^Remover/ }).last().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(button('Ver detalhes de Returnal')).toHaveCount(0)
  })
  await step('sair, entrar novamente e desconectar a plataforma', async () => {
    await route('perfil', 'Do seu jeito.'); await button('Sair da conta').click()
    await page.getByRole('textbox', { name: 'E-mail' }).fill('ana@example.com')
    await page.getByLabel('Senha', { exact: true }).fill('senha-de-teste'); await button('Entrar').click()
    await expect(page.getByText('Suas bibliotecas conectadas foram atualizadas.')).toBeVisible(); await shot('inicio')
    await route('plataformas', 'Uma só coleção.'); await button('Desconectar Steam').click(); await button('Confirmar desconexão').click()
    await expect(button('Entrar com Steam')).toBeVisible()
  })
  await step('celular sem rolagem horizontal', async () => {
    await page.setViewportSize({ width: 375, height: 812 })
    for (const [id, heading] of [['inicio', /Bom te ver/], ['biblioteca', 'Sua biblioteca.'], ['plataformas', 'Uma só coleção.'], ['recomendacoes', 'Seu próximo play.'], ['perfil', 'Do seu jeito.']]) {
      await route(id, heading)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id); await shot(`celular-${id}`)
    }
  })
  hosts.delete('localhost:4199'); hosts.delete('steamcommunity.com'); hosts.delete('image.test')
  assert.deepEqual([...hosts], [], 'nenhum outro servidor é acessado pela página')
  assert.deepEqual(problems, [])
} finally { await browser.close(); await server.close() }
