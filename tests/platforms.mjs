/** Respostas simuladas da Steam e da PlayStation. Qualquer outro destino é recusado. */
export const STEAM_ID = '76561198000000001', NPSSO = 'n'.repeat(64)
export const calls = []
export const state = { expiresIn: 3600, refreshStatus: 200, limited: false, refreshes: 0, steamGames: null }
const reply = (data, status = 200, headers) => new Response(typeof data === 'string' ? data : JSON.stringify(data), { status, headers })
const guideCard = `<div id="x" class="workshopItemCollectionContainer"><a data-appid="620" data-publishedfileid="2936034273">
  <img class="workshopItemPreviewImage" src="https://image.test/guia.png?a=1&amp;b=2"><img class="fileRating" src="https://image.test/5-star.png?v=2" />
  <div class="workshopItemTitle"> Guia de conquistas &amp; segredos </div><div>por <span class="workshopItemAuthorName">Cynic</span></div><div class="workshopItemShortDesc">Passo a passo.</div></a></div>`
const guidePage = `<div class="workshopItemTitle">Guia de conquistas &amp; segredos</div><div class="guideAuthors">Por Cynic</div><div class="guide subSections">
  <div class="subSection detailBox" id="1"><div class="subSectionTitle"> Introdução </div><div class="subSectionDesc"><br><div class="bb_h1"><b>Capítulo 1</b></div>Use o <i>portal</i> &lt;azul&gt;.<script>alert(1)</script><br>
    <a class="bb_link" href="https://steamcommunity.com/linkfilter/?u=https%3A%2F%2Fexample.com%2Fmapa">mapa</a> <a href="javascript:alert(1)">golpe</a><img src="x" onerror="alert(1)">
    <div class="bb_table"> <div class="bb_table_tr"> <div class="bb_table_th">Fase</div><div class="bb_table_td">1</div></div></div><ul class="bb_ul"><li>Um</li></ul><span class="bb_spoiler"><span>Final secreto</span></span>
  </div></div><div style="clear: both"></div><div class="subSection detailBox" id="2"><div class="subSectionTitle">Fim</div><div class="subSectionDesc">Pronto</div></div></div>`
const roadmapIndex = [['god-of-war-2018-trophy-guide-roadmap/', 'God of War (2018)'], ['god-of-war-ragnarok-trophy-guide-roadmap/', 'God of War Ragnarok'], ['guides/bloodborne.html', 'Bloodborne'],
  ['portal-2-wiki/', 'Portal 2'], ['cod-4-2019-trophy-guide/', 'Modern Warfare 4 (2019)'], ['cod-4-2026-trophy-guide/', 'Modern Warfare 4 (2026)'], ['the-last-of-us-2-trophy-guide-roadmap/', 'The Last of Us 2']]
  .map(([path, name]) => `<li><a href="https://www.powerpyx.com/${path}">${name}</a></li>`).join('')
const trophyImage = grade => `<img class="inlineimg" title="${grade} Trophy" src="//x" />`
const roadmapPage = `<h2>God of War Trophy Roadmap</h2> <ul> <li><b>Estimated trophy difficulty</b>: 6-7/10 (depends &#8211; <a href="#x">note</a>)</li>
  <li><b>Approximate amount of time to platinum</b>: 50h-100h+</li>
  <li><b>Offline Trophies</b>: 36 (1${trophyImage('Platinum')}, 4${trophyImage('Gold')}, 9${trophyImage('Silver')}, 22${trophyImage('Bronze')})</li>
  <li><strong>Online Trophies</strong>: 1 (1${trophyImage('Bronze')}) &#8211; 5 ${trophyImage('Gold')} Outro</li>
  <li><b>Number of missable trophies</b>: No missable trophies <ul><li>${trophyImage('Gold')} Item</li></ul></li>
  <li><b>Does difficulty affect trophies?</b>: No, play on easy</li><li><strong>Minimum Playthroughs</strong>: 1</li></ul><h3>Introduction</h3><li><b>Minimum Playthroughs</b>: 9</li>`
const counts = (bronze, platinum = 0) => ({ bronze, silver: 0, gold: 0, platinum })

export async function platformFetch(input, options = {}) {
  const url = new URL(input)
  calls.push(url)
  if (url.host === 'www.powerpyx.com') return reply({ '/guides/': roadmapIndex, '/god-of-war-2018-trophy-guide-roadmap/': roadmapPage, '/guides/bloodborne.html': '<p>Guia antigo</p>' }[url.pathname] || '', 200)
  if (url.pathname.endsWith('/guides/')) {
    if (url.pathname.includes('/1091500/')) return reply('<div class="contentcheck_desc_ctn"></div>')
    return reply(url.searchParams.get('searchText') === 'nada' ? '<html></html>' : guideCard)
  }
  if (url.pathname === '/sharedfiles/filedetails/') return reply(url.searchParams.get('id') === '2936034273' ? guidePage : '<html></html>')
  if (url.host === 'steamcommunity.com') return reply(options.body.get('openid.mode') === 'check_authentication' ? 'ns:x\nis_valid:true\n' : '')
  if (url.host === 'api.steampowered.com') {
    if (url.pathname.includes('GetGlobalAchievementPercentages')) return reply({ achievementpercentages: { achievements: [{ name: 'A1', percent: '74.8' }, { name: 'A2', percent: '3.2' }] } })
    if (url.searchParams.get('key') !== 'chave-de-teste') return reply({}, 403)
    if (url.pathname.includes('GetOwnedGames')) {
      const games = state.steamGames || [{ appid: 620, name: 'Portal 2', playtime_forever: 600 }, { appid: 1145360, name: 'Hades', playtime_forever: 0 }, { appid: 504230, name: 'Celeste', playtime_forever: 90 }]
      return reply({ response: { game_count: games.length, games } })
    }
    if (url.pathname.includes('GetSchemaForGame')) return reply({ game: url.searchParams.get('appid') === '504230' ? {} : { gameName: 'x', availableGameStats: { achievements: [{ name: 'A1', displayName: 'Primeiro' }, { name: 'A2', displayName: 'Segundo' }] } } })
    return reply({ playerstats: { success: true, achievements: [{ apiname: 'A1', achieved: 1, unlocktime: 1700000000 }, { apiname: 'A2', achieved: 0, unlocktime: 0 }] } })
  }
  if (url.pathname === '/api/storesearch/') return reply({ items: [{ type: 'app', name: 'God of War Ragnarök', id: 2322010 }, { type: 'app', name: 'God of War', id: 1593500 }] })
  if (url.host === 'store.steampowered.com') {
    const id = url.searchParams.get('appids')
    return reply({ [id]: { success: true, data: { genres: [{ description: 'Ação' }], metacritic: { score: 95 } } } })
  }
  if (url.host === 'ca.account.sony.com') {
    if (url.pathname.endsWith('/authorize')) return options.headers.Cookie === `npsso=${NPSSO}`
      ? reply('', 302, { Location: 'com.scee.psxandroid.scecompcall://redirect/?code=v3.abc' }) : reply('', 302, { Location: 'https://my.account.sony.com/login?error=login_required' })
    if (options.body.get('grant_type') === 'refresh_token') { state.refreshes++; if (state.refreshStatus !== 200) return reply({ error: 'invalid_grant' }, state.refreshStatus) }
    return reply({ access_token: 'T'.repeat(5000), refresh_token: 'R'.repeat(800), expires_in: state.expiresIn })
  }
  if (url.host.endsWith('np.playstation.com')) {
    const { pathname } = url
    if (pathname.includes('/concepts')) return reply([{ genres: ['ROLE_PLAYING_GAMES', 'HORROR'], starRating: { score: '4.6', total: 900 } }])
    if (options.headers.Authorization !== `Bearer ${'T'.repeat(5000)}`) return reply({}, 401)
    if (state.limited) return reply({}, 429)
    if (pathname.endsWith('/trophySummary')) return reply({ accountId: '123456' })
    if (pathname.endsWith('/users/me/trophyTitles')) return reply({ trophyTitles: [
      { npServiceName: 'trophy2', npCommunicationId: 'NPWR1', trophyTitleName: 'Bloodborne™', trophyTitleIconUrl: 'https://image.test/b.png', definedTrophies: counts(2, 1), earnedTrophies: counts(2, 1) },
      { npServiceName: 'trophy', npCommunicationId: 'NPWR2', trophyTitleName: 'Troféus do God of War', definedTrophies: counts(3, 1), earnedTrophies: counts(1) },
      { npServiceName: 'trophy2', npCommunicationId: 'NPWR3', trophyTitleName: 'God of War', definedTrophies: counts(3, 1), earnedTrophies: counts(2) },
    ] })
    if (pathname.endsWith('/titles/trophyTitles')) return reply({ titles: [] })
    if (pathname.includes('/gamelist/')) return reply({ titles: [{ titleId: 'CUSA00900_00', name: 'Bloodborne', playDuration: 'PT45H30M' }, { titleId: 'PPSA00001_00', name: 'Returnal', playDuration: 'PT30M' }] })
    if (pathname.includes('/graphql/')) {
      const { start } = JSON.parse(url.searchParams.get('variables'))
      return reply({ data: { purchasedTitlesRetrieve: { games: start ? [] : [{ titleId: 'CUSA99999_00', name: 'Persona 5', image: { url: 'https://image.test/p.png' } }, { titleId: 'CUSA00900_00', name: 'Bloodborne' }] } } })
    }
    if (pathname.includes('/trophyGroups/all/trophies')) return reply({ trophies: pathname.includes('/users/me/')
      ? [{ trophyId: 0, trophyEarnedRate: '4.5', earned: pathname.includes('NPWR1'), earnedDateTime: '2025-01-01T00:00:00Z' }, { trophyId: 1, earned: true }, { trophyId: 2, earned: false }]
      : [{ trophyId: 0, trophyName: 'Platina', trophyType: 'platinum' }, { trophyId: 1, trophyName: 'Bronze um', trophyType: 'bronze' }, { trophyId: 2, trophyName: 'Bronze dois', trophyType: 'bronze' }] })
  }
  throw new TypeError(`Destino não permitido: ${url.host}`)
}

export function steamReturn(target, accountId = STEAM_ID) {
  const request = new URL(target).searchParams
  const callback = new URL(request.get('openid.return_to'))
  const id = `https://steamcommunity.com/openid/id/${accountId}`
  Object.entries({ ns: 'http://specs.openid.net/auth/2.0', mode: 'id_res', op_endpoint: 'https://steamcommunity.com/openid/login', claimed_id: id, identity: id,
    return_to: request.get('openid.return_to'), response_nonce: 'n', assoc_handle: 'h', sig: 's',
    signed: 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle' }).forEach(([key, value]) => callback.searchParams.set(`openid.${key}`, value))
  return callback.href
}
