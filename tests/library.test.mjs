import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { zipSync, strToU8, unzipSync } from 'fflate'
import { signedClient } from './client.mjs'
import { platformFetch } from './platforms.mjs'
import { comparable } from '../server/text.js'
import { readCsv } from '../src/lib/importFile.js'

const game = (title, extra) => ({ title, platforms: ['Manual'], ...extra })
const csv = text => new File([text], 'jogos.csv')

test('RF01-RF04: cadastro, login, perfil e preferências', async () => {
  const { api, session } = await signedClient()
  await assert.rejects(api.register({ name: 'Outra', email: 'ANA@example.com', password: 'senha-de-teste' }), { status: 409 })
  await assert.rejects(api.register({ name: 'Outra', email: 'outra@example.com', password: 'curta' }), { status: 400 })
  await assert.rejects(api.login({ email: 'ana@example.com', password: 'errada-123' }), { status: 401 })
  await assert.rejects(api.login({ email: 'ninguem@example.com', password: 'errada-123' }), { status: 401 })
  assert.equal((await api.login({ email: ' Ana@example.com ', password: 'senha-de-teste' })).id, session.id)
  const profile = await api.saveProfile({ name: 'Ana Silva', email: 'contato@example.com', genres: ['rpg'], platforms: ['Steam'], maxDuration: 40, minRating: null, maxDifficulty: 3 })
  assert.deepEqual(profile, { id: session.id, name: 'Ana Silva', email: 'contato@example.com', loginEmail: 'ana@example.com', genres: ['RPG'], platforms: ['Steam'], maxDuration: 40, minRating: null, maxDifficulty: 3 })
  assert.deepEqual(await api.profile(), profile)
  await assert.rejects(api.saveProfile({ ...profile, maxDifficulty: 9 }), { status: 400 })
})

test('cada conta tem a própria biblioteca', async () => {
  const { api, session } = await signedClient()
  await api.addGame(game('Hades'))
  const other = await api.register({ name: 'Beto', email: 'beto@example.com', password: 'senha-de-teste' })
  api.setAccessToken(other.accessToken)
  assert.deepEqual(await api.games(), [])
  api.setAccessToken(session.accessToken)
  assert.equal((await api.games()).length, 1)
  api.logout()
  await assert.rejects(api.games(), { status: 401 })
})

test('biblioteca: adicionar, editar, duplicado, remover', async () => {
  const { api } = await signedClient()
  const created = await api.addGame(game('Pokémon', { genres: ['acao', 'Ação'], hours: 3, rating: 9 }))
  assert.equal(created.status, 'Abandonado'); assert.deepEqual(created.genres, ['Ação']); assert.equal(created.duration, null)
  await assert.rejects(api.addGame(game(' pokemon ')), { status: 409 })
  await assert.rejects(api.addGame(game('X', { rating: 11 })), { status: 400 })
  await assert.rejects(api.addGame({ title: 'Sem plataforma' }), { status: 400 })
  const other = await api.addGame(game('Outro'))
  await assert.rejects(api.updateGame(other.id, { title: 'POKEMON' }), { status: 409 })
  const edited = await api.updateGame(created.id, { title: 'Pokémon Z', platforms: ['Xbox', 'Manual'], status: 'Jogando', duration: 12 })
  assert.deepEqual([edited.title, edited.status, edited.duration, edited.platforms], ['Pokémon Z', 'Jogando', 12, ['Xbox', 'Manual']])
  await api.addGame(game('Pokémon'))
  await api.removeGame(created.id)
  await assert.rejects(api.game(created.id), { status: 404 })
})

test('backlog: incluir, retirar, status e prioridade', async () => {
  const { api } = await signedClient()
  const { id } = await api.addGame(game('Celeste'))
  await assert.rejects(api.addBacklog(id), { status: 409 })
  assert.equal((await api.updateBacklog(id, { priority: 'Alta' })).priority, 'Alta')
  await api.removeBacklog(id)
  await assert.rejects(api.updateBacklog(id, { status: 'Jogando' }), { status: 404 })
  assert.equal((await api.addBacklog(id)).backlog, true)
})

test('importação CSV aceita válidos e explica cada rejeição', async () => {
  const { api } = await signedClient()
  await api.addGame(game('Hades'))
  const report = await api.importFile(csv('﻿Título;Plataforma;Gênero;Horas;Duração;Avaliação\r\n"Nier; Automata";Steam;RPG;0;21,5;9\r\n;Steam;;;;\r\nnier; automata\r\nHades;;;;;\r\nX;Nintendo;;;;\r\nY;;;abc;;\r\nZ;;;;;42\r\n"Nier; Automata";;;;;\r\n'))
  assert.deepEqual([report.total, report.added, report.updated, report.status], [8, 1, 0, 'COMPLETED'])
  assert.equal(report.accepted[0].title, 'Nier; Automata')
  const reasons = Object.fromEntries(report.rejected.map(item => [item.row, item.reason]))
  assert.equal(reasons[3], 'Título ausente.'); assert.equal(reasons[5], 'Jogo já cadastrado.'); assert.equal(reasons[7], 'Valor numérico inválido.')
  assert.match(reasons[8], /Avaliação/); assert.equal(reasons[9], 'Jogo repetido na planilha.'); assert.equal(reasons[6], 'Plataforma inválida.')
  assert.equal((await api.games()).find(item => item.title.startsWith('Nier')).duration, 21.5)
  assert.equal((await api.imports()).length, 1)
  await assert.rejects(api.importFile(csv('plataforma\nSteam')), /coluna obrigatória/)
  await assert.rejects(api.importFile(new File(['x'], 'a.txt')), /CSV ou Excel/)
  await assert.rejects(api.importFile(csv('titulo\n"aberto')), /aspas/)
  const template = await api.importFile(new File([await api.importTemplate()], 'modelo.csv'))
  assert.equal(template.added, 1)
})

test('leitor CSV: vírgula, aspas duplas e quebra de linha interna', () => {
  assert.deepEqual(readCsv('titulo,horas\n"A ""B""\nC",2\n\n'), [['titulo', 'horas'], ['A "B"\nC', '2']])
})

test('importação Excel e recusa de fórmulas', async () => {
  const { api } = await signedClient()
  const bytes = readFileSync(new URL('./fixtures/biblioteca.xlsx', import.meta.url))
  const report = await api.importFile(new File([bytes], 'biblioteca.xlsx'))
  assert.ok(report.added > 0, JSON.stringify(report))
  const files = unzipSync(bytes)
  const sheet = Object.keys(files).find(name => name.startsWith('xl/worksheets/') && name.endsWith('.xml'))
  files[sheet] = strToU8(Buffer.from(files[sheet]).toString().replace(/<\/sheetData>/, '<row r="99"><c r="A99"><f>1+1</f><v>2</v></c></row></sheetData>'))
  await assert.rejects(api.importFile(new File([zipSync(files)], 'formula.xlsx')), /fórmulas/)
  await assert.rejects(api.importFile(new File(['lixo'], 'ruim.xlsx')), /Não foi possível ler/)
})

test('importação de 5.000 jogos termina em tempo aceitável', async () => {
  const { api } = await signedClient()
  const started = Date.now()
  const report = await api.importFile(csv(`titulo\n${Array.from({ length: 5000 }, (_, index) => `Jogo ${index}`).join('\n')}`))
  assert.equal(report.added, 5000); assert.ok(Date.now() - started < 8000)
  await assert.rejects(api.importFile(csv(`titulo\n${'A\n'.repeat(5001)}`)), /5\.000/)
})

test('recomendações: ranking, K, critérios, nova sugestão e mensagens', async () => {
  const { api } = await signedClient()
  assert.equal((await api.recommendations({ k: 4 })).status, 'EMPTY_LIBRARY')
  await api.addGame(game('Favorito', { genres: ['RPG'], rating: 9.5, duration: 10, difficulty: 2, favorite: true, priority: 'Alta' }))
  await api.addGame(game('Médio', { genres: ['Ação'], rating: 6, duration: 50 }))
  await api.addGame(game('Desconhecido'))
  await api.addGame(game('Pronto', { status: 'Concluído' }))
  await api.addGame(game('Favorito Demo', { rating: 10 }))
  const first = await api.recommendations({ k: '2', genre: '', maxDuration: '' })
  assert.deepEqual(first.games.map(item => item.title), ['Favorito', 'Desconhecido'])
  assert.ok(first.games[0].score > first.games[1].score && first.games[0].score <= 100)
  assert.ok(first.games[0].reasons.includes('Muito bem avaliado: 9,5/10'))
  const next = await api.recommendations({ k: 2, exclude: first.games.map(item => item.id) })
  assert.deepEqual(next.games.map(item => item.title), ['Médio'])
  assert.deepEqual((await api.recommendations({ maxDuration: 20 })).games.map(item => item.title), ['Favorito'])
  assert.deepEqual((await api.recommendations({ genre: 'acao' })).games.map(item => item.title), ['Médio'])
  assert.equal((await api.recommendations({ minRating: 9.9 })).status, 'NO_MATCHES')
  assert.equal((await api.recommendations({ focus: 'progress' })).status, 'MISSING_METADATA')
  assert.equal((await api.recommendations({ focus: 'short' })).games[0].title, 'Favorito')
  await assert.rejects(api.recommendations({ k: 21 }), { status: 400 })
  await assert.rejects(api.recommendations({ status: 'Concluído' }), { status: 400 })
})

test('guias: consulta, leitura segura e jogos de outras plataformas', async t => {
  const original = globalThis.fetch
  globalThis.fetch = platformFetch
  t.after(() => { globalThis.fetch = original })
  const { api } = await signedClient()
  const found = await api.searchGuides({ appId: 620, title: 'Portal 2' })
  assert.deepEqual(found.items, [{ id: '2936034273', url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=2936034273', title: 'Guia de conquistas & segredos',
    author: 'Cynic', description: 'Passo a passo.', image: 'https://image.test/guia.png?a=1&b=2', stars: 5 }])
  assert.equal((await api.searchGuides({ appId: 620, title: 'Portal 2', search: 'nada' })).items.length, 0)
  assert.equal((await api.searchGuides({ title: 'God of War™' })).appId, 1593500)
  assert.equal((await api.searchGuides({ title: 'Bloodborne' })).appId, null)
  assert.equal((await api.searchGuides({ appId: 1091500, title: 'Cyberpunk 2077' })).restricted, true)
  const guide = await api.readGuide('2936034273')
  assert.deepEqual([guide.author, guide.sections.map(section => section.title)], ['Cynic', ['Introdução', 'Fim']])
  assert.deepEqual(guide.sections[1].content, ['Pronto'])
  const { content } = guide.sections[0]
  assert.deepEqual(content[0], { t: 'h', c: [{ t: 'b', c: ['Capítulo 1'] }] })
  assert.ok(content.includes(' <azul>.'))
  assert.deepEqual(content.filter(node => node.t === 'a'), [{ t: 'a', href: 'https://example.com/mapa', c: ['mapa'] }])
  assert.doesNotMatch(JSON.stringify(guide), /alert|javascript/)
  await assert.rejects(api.readGuide('1'), { status: 404 })
  await assert.rejects(api.readGuide('../x'), { status: 400 })
})

test('ficha da platina: dados do site de guias, sem confundir jogos', async t => {
  const original = globalThis.fetch
  globalThis.fetch = platformFetch
  t.after(() => { globalThis.fetch = original })
  const { api } = await signedClient()
  const { notes, ...sheet } = (await api.roadmap('God of War™')).sheet
  assert.deepEqual(sheet, { difficulty: { min: 6, max: 7 }, hours: { min: 50, max: 100, more: true }, total: 37, grades: { platinum: 1, gold: 4, silver: 9, bronze: 23 },
    missable: 0, online: 1, playthroughs: 1, difficultyMatters: false })
  assert.equal(notes[0].text, '6-7/10 (depends – note)')
  assert.deepEqual(await api.roadmap('Bloodborne'), { found: true, source: 'PowerPyx', title: 'Bloodborne', url: 'https://www.powerpyx.com/guides/bloodborne.html', sheet: null })
  for (const title of ['Portal 2', 'Modern Warfare 4', 'God of War II']) assert.deepEqual(await api.roadmap(title), { found: false })
  await assert.rejects(api.roadmap(' '), { status: 400 })
  assert.equal(comparable('The Last of Us™ Part II'), comparable('The Last of Us 2'))
  assert.equal(comparable('Marvel’s Spider-Man'), comparable("Marvel's Spider-Man"))
})

test('guias: cadastro, validação da URL e remoção', async () => {
  const { api } = await signedClient()
  const { id } = await api.addGame(game('Portal 2', { appId: 620 }))
  assert.equal((await api.guides(id)).communityUrl, 'https://steamcommunity.com/app/620/guides/')
  for (const url of ['javascript:alert(1)', 'https://a:b@x.com', 'nada']) await assert.rejects(api.addGuide(id, { title: 'T', url, source: 'S' }), { status: 400 })
  const guide = await api.addGuide(id, { title: 'Guia', url: 'https://example.com/g', source: 'Pessoal' })
  assert.equal((await api.guides(id)).items.length, 1)
  await api.removeGuide(guide.id)
  assert.equal((await api.guides(id)).available, false)
})
