import { withAccount } from '../server/accounts.js'
import { body, endpoint } from '../server/http.js'
import { playStationGames } from '../server/playstation.js'
import { steamGames } from '../server/steam.js'

export const POST = endpoint(async request => {
  const { platform } = await body(request)
  return withAccount(request, platform, async account => ({
    accountId: account.accountId,
    games: platform === 'Steam' ? await steamGames(account.accountId) : await playStationGames(account),
  }))
})
